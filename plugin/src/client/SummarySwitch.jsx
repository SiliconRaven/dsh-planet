// 「用 AI 写一句话摘要」: whether a small model writes the one-line turn summaries (host
// /summaries/settings). On, a piece of each turn goes to the model and a few tokens are spent; off,
// the summaries are rule-made (tool and file names). Shown once the host can switch it.
import React, { useEffect, useState } from "react";
import { hostHas } from "../shared/hostFeatures.js";

const ROUTE = "/api/dsh-planet/summaries/settings";

export function SummarySwitch({ rt, fetchImpl = (...a) => globalThis.fetch(...a) }) {
  const can = hostHas(rt.blueprints?.host, "summaries.settings");
  const [mode, setMode] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => {
    if (!can) return undefined;
    let live = true;
    fetchImpl(ROUTE, { credentials: "same-origin" }).then((r) => r.json()).then((d) => { if (live && d?.mode) setMode(d.mode); }).catch(() => {});
    return () => { live = false; };
  }, [can]);
  if (!can) return null;
  const flip = async () => {
    const next = mode === "model" ? "rule" : "model";
    setError(null);
    try {
      const r = await fetchImpl(ROUTE, { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ mode: next }) });
      const d = await r.json();
      if (!r.ok || d?.ok === false) throw new Error(d?.error ?? `HTTP ${r.status}`);
      setMode(d.mode);
    } catch (err) { setError(`没改成：${String(err?.message ?? err).slice(0, 80)}`); }
  };
  return (
    <>
      <label className="dpl-set-chk" title="开着：DeepSeek 的小模型给每一轮对话写一句摘要，会把这一轮的片段发给模型、花少量 token。关着：只用规则摘要（工具名、文件名）。">
        <input type="checkbox" checked={mode === "model"} disabled={mode === null} onChange={flip} />
        用 AI 写一句话摘要（会把对话片段发给模型、花少量 token）
      </label>
      {error ? <p className="dpl-wallet-setting-error" role="status">{error}</p> : null}
    </>
  );
}
