/**
 * dsh-planet — summary settings: the defaults live here and nowhere else (docs/M3b-world.md §8.1).
 *
 * There is no settings UI yet. A later one (or the user by hand) overrides any field through
 * `~/.dsh/dsh-planet/settings.json` → `{ "summary": { ... } }`, or the Host config row of the plugin
 * (`config.summary`); both are merged over these defaults and validated by mergeSummarySettings().
 */

export const SUMMARY_DEFAULTS = Object.freeze({
  /** "model": a small model writes the turn summary; "rule": rule summaries only. Off by default (the
   * user's call for the release): "model" sends a piece of each turn to a model and spends tokens, so
   * the player turns it on in the planet's settings. */
  mode: "rule",
  /** "" = follow the session's own route when it is a DeepSeek provider, else FALLBACK_PROVIDER. */
  provider: "",
  /** "" = the session's own model. */
  model: "deepseek-flash",
  /** Every N tool calls also ask the model for a live summary; 0 = live lines are rules only. */
  liveModelEverySteps: 0,
  /** Length of a summary, in characters (10..80). */
  maxChars: 30,
  /** "auto" = the language of the user's prompt. */
  language: "auto",
  /** false = no model summaries for sub-agent sessions (they still get rule summaries). */
  includeSubagents: false,
  /** Model call timeout. */
  timeoutMs: 15000,
});

export const FALLBACK_PROVIDER = "deepseek-account";
export const FALLBACK_MODEL = "deepseek-flash";

function clampInt(val, min, max, fallback) {
  const n = Number(val);
  return Number.isFinite(n) ? Math.max(min, Math.min(max, Math.round(n))) : fallback;
}

/** Merge a partial over `base` (defaults), keeping only valid values. */
export function mergeSummarySettings(base = SUMMARY_DEFAULTS, partial = {}) {
  const b = base && typeof base === "object" ? base : SUMMARY_DEFAULTS;
  const p = partial && typeof partial === "object" ? partial : {};
  return {
    mode: p.mode === "model" || p.mode === "rule" ? p.mode : b.mode,
    provider: typeof p.provider === "string" ? p.provider.trim() : b.provider,
    model: typeof p.model === "string" ? p.model.trim() : b.model,
    liveModelEverySteps: clampInt(p.liveModelEverySteps, 0, 50, b.liveModelEverySteps),
    maxChars: clampInt(p.maxChars, 10, 80, b.maxChars),
    language: p.language === "auto" || p.language === "zh" || p.language === "en" ? p.language : b.language,
    includeSubagents: typeof p.includeSubagents === "boolean" ? p.includeSubagents : b.includeSubagents,
    timeoutMs: clampInt(p.timeoutMs, 1000, 120000, b.timeoutMs),
  };
}

/**
 * Which provider/model a summary call uses, given the settings and the session's latest route
 * (`request/header` config). With the defaults: the session's DeepSeek provider (account or API key)
 * and deepseek-flash; a session on another provider falls back to deepseek-account.
 * @param {{ provider: string, model: string }} settings
 * @param {{ provider?: string, model?: string } | null} route
 */
export function summaryRoute(settings, route) {
  const routeProvider = typeof route?.provider === "string" && route.provider ? route.provider : null;
  const routeModel = typeof route?.model === "string" && route.model ? route.model : null;
  if (!settings.model) {
    // follow the session's own model entirely (agent-pulse's "" + "")
    return { provider: settings.provider || routeProvider || FALLBACK_PROVIDER, model: routeModel || FALLBACK_MODEL };
  }
  const deepseek = routeProvider && /deepseek/i.test(routeProvider) ? routeProvider : null;
  return { provider: settings.provider || deepseek || FALLBACK_PROVIDER, model: settings.model };
}
