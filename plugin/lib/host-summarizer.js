/**
 * dsh-planet — one-line model summaries through the optional `llm` service, ported from
 * dsh-agent-pulse lib/host/summarizer.js (its docs/contract.md §7): frame the turn as JSON, stream
 * `llm.stream`, accept finish "stop" (or a clipped "max-tokens" with text), strip Markdown/quotes and
 * clamp to maxChars at a clause break.
 */
import * as crypto from "node:crypto";

/** CJK in the prompt → zh, else en (unless the setting forces one). */
export function detectLanguage(promptHead = "", preferred = "auto") {
  if (preferred === "zh" || preferred === "en") return preferred;
  return /[㐀-鿿]/.test(promptHead) ? "zh" : "en";
}

export function buildSystemPrompt(lang, maxChars) {
  if (lang === "zh") {
    return `你是一个对话摘要生成器。根据输入的JSON信息，用一句话总结智能体做的事情。要求：纯文本，不要引号，不要Markdown，不要换行，不超过${maxChars}字。`;
  }
  return `You are a conversation summarizer. Summarize what the agent did or is doing in one concise sentence based on the input JSON. Plain text only, no quotes, no markdown, no newlines, at most ${maxChars} characters.`;
}

/** Clamp without cutting mid-word: prefer the last sentence/clause break that keeps ≥ 60 %. */
export function clampSentence(text, maxChars) {
  if (text.length <= maxChars) return text;
  const head = text.slice(0, maxChars);
  let cut = -1;
  for (const mark of ["。", "！", "？", ".", "!", "?", "；", ";", "，", ",", "、"]) cut = Math.max(cut, head.lastIndexOf(mark));
  if (cut >= Math.floor(maxChars * 0.6)) {
    const kept = head.slice(0, cut + 1);
    return /[，,、；;]$/.test(kept) ? `${kept.slice(0, -1)}…` : kept;
  }
  return `${head.slice(0, maxChars - 1)}…`;
}

export function normalizeSummary(raw, maxChars = 30) {
  if (typeof raw !== "string") return "";
  let text = raw.trim();
  text = text.replace(/```[a-z]*\n?/gi, "").replace(/```/g, "");
  text = text.replace(/`([^`]+)`/g, "$1");
  text = text.replace(/[*_~#]/g, "");
  text = text.replace(/^[-*+]\s+/gm, "");
  text = text.replace(/[\r\n\t]+/g, " ").trim();
  text = text.replace(/^["'“”‘’「」『』\s]+|["'“”‘’「」『』\s]+$/g, "").trim();
  return clampSentence(text, maxChars);
}

function timeoutSignal(ms, parent) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error(`summary timed out after ${ms}ms`)), ms);
  const onAbort = () => { clearTimeout(timer); controller.abort(parent.reason); };
  if (parent?.aborted) onAbort();
  else parent?.addEventListener("abort", onAbort, { once: true });
  return {
    signal: controller.signal,
    cleanup() { clearTimeout(timer); parent?.removeEventListener("abort", onAbort); },
  };
}

const LIGHT_EFFORTS = ["none", "off", "minimal", "low"];

/**
 * The lightest reasoning effort the model supports (`llm.resolveModelInfo(provider, model, signal)`
 * → `{ reasoning?: { efforts: {id}[] } }`), or undefined (adapter defaults). Without it a reasoning
 * model may spend the whole output budget thinking and finish with no text.
 */
export async function lightestEffort(llm, provider, model, signal) {
  if (typeof llm.resolveModelInfo !== "function") return undefined;
  try {
    const info = await llm.resolveModelInfo(provider, model, signal);
    const ids = (info?.reasoning?.efforts ?? []).map((e) => String(e.id));
    return LIGHT_EFFORTS.find((id) => ids.includes(id)) ?? ids[0];
  } catch {
    return undefined;
  }
}

/**
 * @param {{ llm, provider: string, model: string, framedData: object, maxChars?: number,
 *   language?: "auto"|"zh"|"en", timeoutMs?: number, sessionId: string, signal?: AbortSignal }} o
 * @returns {Promise<string>}
 */
export async function generateModelSummary(o) {
  const { llm, provider, model, framedData, maxChars = 30, language = "auto", timeoutMs = 15000, sessionId, signal } = o;
  if (!llm || typeof llm.stream !== "function") throw new Error("llm service with stream() is required");
  const lang = detectLanguage(framedData.userPrompt || "", language);
  // Ask for a little less than the hard limit; models overshoot character counts.
  const system = buildSystemPrompt(lang, Math.max(8, Math.round(maxChars * 0.8)));
  const messages = [Object.freeze({
    id: crypto.randomUUID(),
    role: "user",
    content: [{ type: "text", text: JSON.stringify(framedData) }],
    source: { kind: "dsh-planet" },
  })];
  const { signal: callSignal, cleanup } = timeoutSignal(timeoutMs, signal);
  try {
    callSignal.throwIfAborted();
    const reasoningEffort = await lightestEffort(llm, provider, model, callSignal);
    const stream = llm.stream({
      provider, model, messages, system, maxTokens: 600,
      ...(reasoningEffort === undefined ? {} : { reasoningEffort }),
      sessionId, purpose: "dsh-planet-summary", signal: callSignal,
    });
    let raw = "";
    let finish = null;
    for await (const chunk of stream) {
      callSignal.throwIfAborted();
      if (!chunk || typeof chunk !== "object") continue;
      if (chunk.type === "text-delta" && typeof chunk.text === "string") raw += chunk.text;
      else if (chunk.type === "finish") finish = chunk.reason?.kind ?? null;
    }
    callSignal.throwIfAborted();
    const usable = finish === null || finish === "stop" || (finish === "max-tokens" && raw.trim() !== "");
    if (!usable) throw new Error(`summary stream finished with ${finish}`);
    const text = normalizeSummary(raw, maxChars);
    if (!text) throw new Error("summary stream produced no text");
    return text;
  } finally {
    cleanup();
  }
}
