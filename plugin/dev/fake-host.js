// A stand-in for the host's island routes (lib/host-blueprints.js and friends, docs/blueprint-api.md)
// for the harness: blueprints with versions, the model library, the player's presets, the AI's drafts,
// sharing files. In memory, no validation beyond the shape; good enough to drive the client.
// The model library: rename, tags, delete (409 with usedBy while an island, a draft or a preset uses
// the model, unless forced); a few blocks models of the player's and the AI's, one that cannot load.
//
//   ?host=old   the host as before presets and drafts (those routes answer 404)
//   ?host=off   no island routes at all (DSH not restarted since they came)
//
// __harness.aiDraft(islandId, { steps, ms }) pretends a DSH conversation builds a draft step by step.
//
// createFakeMods: the mod feed (lib/host-mods.js, docs/mod-api.md) with plugins' planets, for
// ?modPlanets=1 (a WSL plugin declares 「WSL · Ubuntu」 and claims the Linux-path islands) and
// ?modPlanets=2 (also 「WSL · Debian」, order -1, claiming /home/mu/tower-defense by prefix).
// __harness.mods.planet({...}) / clearPlanet(from, key) change them while the page runs.
import { HOST_FEATURES_NEEDED } from "../src/shared/hostFeatures.js";

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const clone = (v) => (v == null ? v : JSON.parse(JSON.stringify(v)));
const LAMP = { parts: [
  { shape: "box", size: [12, 2, 9], pos: [0, 1, 0], color: "#35404d" },
  { shape: "cyl", size: [3, 15, 3], pos: [0, 9.5, 0], color: "#677583" },
  { shape: "box", size: [10, 5, 4], pos: [0, 19.5, 0], color: "#c87cff", mat: "glow" },
] };
const TOWER = { parts: [
  { shape: "box", size: [30, 4, 30], pos: [0, 2, 0], color: "#2d3447" },
  { shape: "box", size: [22, 90, 22], pos: [0, 49, 0], color: "#3b4a6b" },
  { shape: "box", size: [23, 3, 23], pos: [0, 70, 0], color: "#45e0ff", mat: "glow" },
  { shape: "cone", size: [14, 26, 14], pos: [0, 107, 0], color: "#ff4fd8", mat: "glow" },
] };
const SAKURA = { parts: [
  { shape: "cyl", size: [5, 26, 5], pos: [0, 13, 0], color: "#7a5233" },
  { shape: "cyl", size: [2.4, 12, 2.4], pos: [5, 24, 0], rot: [0, 0, -0.7], color: "#7a5233" },
  { shape: "sphere", size: [30, 22, 28], pos: [0, 36, 0], color: "#f6b7cf" },
  { shape: "sphere", size: [18, 15, 18], pos: [11, 30, 5], color: "#f9c9db" },
  { shape: "sphere", size: [17, 14, 16], pos: [-10, 31, -4], color: "#efa3c0" },
  { shape: "box", size: [26, 2, 26], pos: [0, 1, 0], color: "#6bb05b" },
] };
const MILL = { parts: [
  { shape: "box", size: [20, 3, 20], pos: [0, 1.5, 0], color: "#9c7a54" },
  { shape: "cyl", size: [15, 34, 15], pos: [0, 20, 0], color: "#f1e6d2" },
  { shape: "cone", size: [18, 12, 18], pos: [0, 43, 0], color: "#c2553d" },
  { shape: "box", size: [4, 6, 1], pos: [0, 8, 7.6], color: "#5b4636" },
  { shape: "box", size: [3, 40, 1], pos: [0, 32, 9], rot: [0, 0, 0.5], color: "#e9dcc4" },
  { shape: "box", size: [3, 40, 1], pos: [0, 32, 9], rot: [0, 0, -1.07], color: "#e9dcc4" },
  { shape: "cyl", size: [3, 3, 3], pos: [0, 32, 9.5], rot: [1.5708, 0, 0], color: "#5b4636" },
] };
const SHAPE_TRIS = { box: 12, cyl: 48, cone: 24, sphere: 168 };
/** A blocks model's size [w, h, d] (mm, rotations ignored) and triangles, as the host reports them. */
function blocksSize(model) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const p of model.parts ?? []) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], p.pos[k] - p.size[k] / 2); hi[k] = Math.max(hi[k], p.pos[k] + p.size[k] / 2); }
  return lo[0] === Infinity ? [24, 24, 24] : hi.map((h, k) => Math.round((h - lo[k]) * 10) / 10);
}
const blocksTris = (model) => (model.parts ?? []).reduce((n, p) => n + (SHAPE_TRIS[p.shape] ?? 12), 0);

export function createFakeHost(mode = "on") {
  let summaryMode = "model";
  let rev = 0;
  const earned = { in: 31800, out: 12400, cacheRead: 68600, cacheWrite: 1200, total: 114000 };
  let multiplier = 1, infinite = false;
  const spent = 2400;
  const wallet = () => ({ earned, multiplier, infinite, spent, balance: infinite ? null : Math.floor(earned.total * multiplier) - spent });
  const records = new Map();   // key → { current, rev, at, by, history: [] }
  const drafts = new Map();    // key → { blueprint, baseRev, at, by, steps }
  const outcomes = new Map();  // key → { outcome, at, rev? }
  const presets = [];          // { id, name, icon, blueprint, at, by }
  const files = new Map();     // asset id → model JSON
  const assets = [];
  const addAsset = (name, model, ai = true, { by = "user", tags = [], ago = 0 } = {}) => {
    const id = `asset-${crypto.randomUUID()}`;
    files.set(id, model);
    assets.push({ id, name, type: "blocks", size: blocksSize(model), triangles: blocksTris(model), by, at: Date.now() - ago, ai, tags, url: `/api/dsh-planet/assets/file?id=${id}&path=model.json` });
    return id;
  };
  const lampId = addAsset("紫色灯箱", LAMP, true, { tags: ["灯", "赛博"], ago: 3 * 3600_000 });
  addAsset("霓虹塔", TOWER, true, { by: "agent:s004", tags: ["塔", "赛博"], ago: 26 * 3600_000 });
  addAsset("旧灯塔（不给 AI 用）", TOWER, false, { ago: 9 * 86400_000 });
  addAsset("樱花树", SAKURA, true, { by: "agent:s001", tags: ["树"], ago: 40 * 60_000 });
  addAsset("小风车", MILL, true, { by: "agent:s002", tags: ["田园"], ago: 2 * 86400_000 });
  addAsset("坏掉的模型", { parts: [] }, true, { ago: 12 * 86400_000 });
  /** Where an asset is used: the islands' blueprints, the drafts, the presets (the real host's 409 usedBy). */
  const usedBy = (id) => [
    ...[...records].filter(([, r]) => JSON.stringify(r.current ?? null).includes(id)).map(([key]) => ({ kind: "island", key, name: key })),
    ...[...drafts].filter(([, d]) => JSON.stringify(d.blueprint ?? null).includes(id)).map(([key]) => ({ kind: "draft", key, name: key })),
    ...presets.filter((p) => JSON.stringify(p.blueprint ?? null).includes(id)).map((p) => ({ kind: "preset", id: p.id, name: p.name })),
  ];
  const tidyTags = (list) => [...new Map((Array.isArray(list) ? list : []).filter((t) => typeof t === "string")
    .map((t) => t.replace(/\s+/g, " ").trim().slice(0, 16)).filter(Boolean).map((t) => [t.toLowerCase(), t])).values()].slice(0, 8);
  let pid = 0;
  let catalog = null;
  const roundR = (v) => Math.round(v * 1e6) / 1e6;
  const radiusOf = (key) => {
    const isl = catalog?.islands?.find((entry) => entry.key === key);
    return Number.isFinite(isl?.size) && isl.size > 0 ? roundR(0.2 * isl.size) : null;
  };
  const normMadeFor = (raw) => {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
    const out = {};
    if (typeof raw.key === "string" && raw.key.trim()) out.key = raw.key.trim();
    if (Number.isFinite(raw.r) && raw.r > 0) out.r = roundR(raw.r);
    else if (out.key) {
      const r = radiusOf(out.key);
      if (r !== null) out.r = r;
    }
    return Object.keys(out).length ? out : undefined;
  };

  function commit(key, blueprint, by, note, warnings = []) {
    const old = records.get(key);
    rev += 1;
    records.set(key, { current: clone(blueprint), rev, at: Date.now(), by, note, history: old ? [{ blueprint: old.current, rev: old.rev, at: old.at, by: old.by, note: old.note }, ...old.history].slice(0, 50) : [] });
    return { ok: true, rev, changed: Object.keys(blueprint ?? {}), warnings };
  }
  const presetBlueprintCopy = (bp) => { const b = clone(bp ?? {}); delete b.note; return { ...b, v: 2 }; };

  async function route(path, method, body, url) {
    if (mode === "off") return json({ error: "not found" }, 404);
    const old = mode === "old";
    if (path === "/wallet" || path === "/wallet/settings") {
      if (old) return json({ error: "not found" }, 404);
      if (path === "/wallet" && method === "GET") return json(wallet());
      if (path === "/wallet/settings" && method === "POST") {
        if (!body || (body.multiplier !== undefined && (!Number.isFinite(body.multiplier) || body.multiplier < .001 || body.multiplier > 1000)) ||
            (body.infinite !== undefined && typeof body.infinite !== "boolean")) return json({ error: "无效的钱包设置" }, 400);
        multiplier = body.multiplier ?? multiplier;
        infinite = body.infinite ?? infinite;
        return json(wallet());
      }
    }
    // what this host can do (src/shared/hostFeatures.js); ?host=old: a host from before the route
    if (path === "/host" && method === "GET") return old ? json({ error: "not found" }, 404) : json({ features: [...HOST_FEATURES_NEEDED] });
    if (path === "/summaries/settings") {
      if (old) return json({ error: "not found" }, 404);
      if (method === "POST") summaryMode = body?.mode === "rule" ? "rule" : "model";
      return json({ ok: true, mode: summaryMode });
    }
    if (path === "/catalog" && method === "PUT") { catalog = clone(body); return json({ ok: true }); }
    if (path === "/blueprints" && method === "GET") {
      const key = url.searchParams.get("key");
      if (key) { const r = records.get(key); return json({ key, current: r?.current ?? null, rev: r?.rev ?? 0, history: r?.history ?? [] }); }
      return json({ rev, islands: Object.fromEntries([...records].map(([k, r]) => [k, { current: r.current, rev: r.rev, at: r.at, by: r.by }])) });
    }
    if (path === "/blueprints" && method === "PUT") {
      if (!body?.key || !body?.blueprint || typeof body.blueprint !== "object") return json({ ok: false, errors: ["缺 key 或 blueprint"] }, 400);
      return json(commit(body.key, body.blueprint, body.by ?? "user", body.note));
    }
    if (path === "/blueprints/undo") {
      const r = records.get(body?.key);
      if (!r) return json({ ok: false, errors: ["这座岛没有改过"] }, 409);
      const prev = r.history[0];
      rev += 1;
      records.set(body.key, { current: prev?.blueprint ?? null, rev, at: Date.now(), by: "user", history: r.history.slice(1) });
      return json({ ok: true, rev });
    }
    if (path === "/blueprints/restore") {
      const r = records.get(body?.key);
      const v = r?.history.find((h) => h.rev === body?.rev);
      if (!v) return json({ ok: false, errors: ["没有这一版"] }, 409);
      return json(commit(body.key, v.blueprint, "user", `回到第 ${body.rev} 版`));
    }
    if (path === "/blueprints/mark-bad") return json({ ok: false }, 409);
    if (path === "/assets" && method === "GET") return json({ assets: clone(assets) });
    if (path === "/assets/file") return json(files.get(url.searchParams.get("id")) ?? {}, files.has(url.searchParams.get("id")) ? 200 : 404);
    if (path === "/assets/ai") {
      if (old) return json({ error: "not found" }, 404);
      const a = assets.find((x) => x.id === body?.id);
      if (!a) return json({ ok: false, errors: ["没有这个模型"] }, 404);
      a.ai = !!body.ai;
      return json({ ok: true });
    }
    if (path === "/assets/rename" || path === "/assets/tags" || path === "/assets/delete") {
      if (old) return json({ error: "not found" }, 404);
      const a = assets.find((x) => x.id === body?.id);
      if (!a) return json({ ok: false, errors: ["没有这个模型"] }, 404);
      if (path === "/assets/rename") {
        const name = String(body?.name ?? "").trim();
        if (!name || name.length > 40) return json({ ok: false, errors: ["名字要 1–40 个字"] }, 400);
        a.name = name;
        return json({ ok: true, asset: clone(a) });
      }
      if (path === "/assets/tags") {
        if (!Array.isArray(body?.tags)) return json({ ok: false, errors: ["tags 要是一串文字"] }, 400);
        a.tags = tidyTags(body.tags);
        return json({ ok: true, asset: clone(a) });
      }
      const users = usedBy(a.id);
      if (users.length && body?.force !== true) return json({ ok: false, errors: [`还有 ${users.length} 处在用这个模型`], usedBy: users }, 409);
      assets.splice(assets.indexOf(a), 1);
      files.delete(a.id);
      return json({ ok: true, usedBy: users });
    }
    if (path.startsWith("/presets") || path.startsWith("/drafts") || path.startsWith("/bundle")) if (old) return json({ error: "not found" }, 404);
    if (path === "/presets" && method === "GET") return json({ presets: clone([...presets].sort((a, b) => b.at - a.at)) });
    if (path === "/presets" && method === "PUT") {
      if (body?.id) {
        const p = presets.find((x) => x.id === body.id);
        if (!p) return json({ ok: false, errors: ["没有这个预设"] }, 404);
        if (body.name !== undefined) {
          if (presets.some((x) => x !== p && x.name === body.name)) return json({ ok: false, errors: [`已经有叫「${body.name}」的预设了`] }, 400);
          p.name = String(body.name).slice(0, 40);
        }
        if (body.icon !== undefined) p.icon = body.icon ?? null;
        if (body.blueprint !== undefined) p.blueprint = presetBlueprintCopy(body.blueprint);
        if (Object.hasOwn(body, "madeFor")) {
          const mf = normMadeFor(body.madeFor);
          if (mf) p.madeFor = mf; else delete p.madeFor;
        }
        p.at = Date.now();
        return json({ ok: true, preset: clone(p), warnings: [] });
      }
      const name = String(body?.name ?? "").trim();
      if (!name || name.length > 40) return json({ ok: false, errors: ["名字要 1–40 个字"] }, 400);
      let p = presets.find((x) => x.name === name);
      if (!p) { p = { id: `preset-${++pid}` }; presets.push(p); }
      const mf = normMadeFor(body?.madeFor);
      Object.assign(p, { name, icon: body.icon ?? null, blueprint: presetBlueprintCopy(body.blueprint), at: Date.now(), by: body.by ?? "user" });
      if (mf) p.madeFor = mf; else delete p.madeFor;
      return json({ ok: true, preset: clone(p), warnings: [] });
    }
    if (path === "/presets/delete") {
      const i = presets.findIndex((x) => x.id === body?.id);
      if (i < 0) return json({ ok: false, errors: ["没有这个预设"] }, 404);
      presets.splice(i, 1);
      return json({ ok: true });
    }
    if (path === "/presets/apply") {
      const p = presets.find((x) => x.id === body?.id);
      if (!p) return json({ ok: false, errors: ["没有这个预设"] }, 404);
      const base = clone(records.get(body.key)?.current ?? { v: 2 });
      delete base.placements;
      delete base.remove;
      delete base.replace;
      delete base.growth;
      delete base.anchors;
      delete base.stages;
      delete base.vignettes;
      const applied = presetBlueprintCopy(p.blueprint);
      const warnings = [];
      const targetR = radiusOf(body.key);
      const sourceKey = typeof p.madeFor?.key === "string" ? p.madeFor.key : null;
      const sourceR = Number.isFinite(p.madeFor?.r) && p.madeFor.r > 0 ? p.madeFor.r : (sourceKey ? radiusOf(sourceKey) : null);
      const radiusDiffers = sourceR !== null && targetR !== null && Math.abs(targetR - sourceR) > 1e-6;
      const crossIsland = sourceKey ? sourceKey !== body.key : radiusDiffers;
      if (crossIsland) delete applied.remove;
      if (Array.isArray(applied.placements)) {
        const ratio = crossIsland && sourceR !== null && targetR !== null ? targetR / sourceR : 1;
        const maxR = 1.5 * (targetR ?? 0.2);
        const kept = [];
        let dropped = 0;
        for (const item of applied.placements) {
          let x = ratio !== 1 ? item.x * ratio : item.x;
          let z = ratio !== 1 ? item.z * ratio : item.z;
          if (x === 0) x = 0;
          if (z === 0) z = 0;
          const dist = Math.hypot(x, z);
          if (dist > maxR + 1e-12) { dropped++; continue; }
          if (dist > maxR && dist > 0) { const k = maxR / dist; x = x * k || 0; z = z * k || 0; }
          kept.push({ ...item, x, z });
        }
        if (dropped > 0) warnings.push(`有 ${dropped} 个摆放超出了这座岛，已略过`);
        if (kept.length) applied.placements = kept; else delete applied.placements;
      }
      const next = { ...base, ...applied, v: 2, note: `套用预设：${p.name}` };
      return json(commit(body.key, next, body.by ?? "user", next.note, warnings));
    }
    if (path === "/drafts" && method === "GET") return json({ drafts: Object.fromEntries([...drafts].map(([k, d]) => [k, clone(d)])), outcomes: Object.fromEntries(outcomes) });
    if (path === "/drafts" && method === "PUT") return json(putDraft(body.key, body.blueprint, body.by ?? "user", body.note));
    if (path === "/drafts/commit") {
      const d = drafts.get(body?.key);
      if (!d) return json({ ok: false, errors: ["没有草稿"] }, 404);
      drafts.delete(body.key);
      const r = commit(body.key, d.blueprint, d.by, `采用草稿：${d.steps.at(-1)?.note ?? ""}`);
      outcomes.set(body.key, { outcome: "committed", at: Date.now(), rev: r.rev });
      return json(r);
    }
    if (path === "/drafts/discard") {
      if (!drafts.delete(body?.key)) return json({ ok: false, errors: ["没有草稿"] }, 404);
      outcomes.set(body.key, { outcome: "discarded", at: Date.now() });
      return json({ ok: true });
    }
    if (path === "/bundle" && method === "GET") {
      const ps = (url.searchParams.get("presets") ?? "").split(",").filter(Boolean);
      const as = new Set((url.searchParams.get("assets") ?? "").split(",").filter(Boolean));
      const chosen = presets.filter((p) => ps.includes(p.id));
      for (const p of chosen) JSON.stringify(p.blueprint).replace(/asset-[a-f0-9-]{36}/g, (m) => { as.add(m); return m; });
      return json({ format: "dsh-planet-bundle", v: 1, at: Date.now(), presets: chosen.map((p) => ({ name: p.name, icon: p.icon, blueprint: p.blueprint, ...(p.madeFor ? { madeFor: p.madeFor } : {}) })),
        assets: assets.filter((a) => as.has(a.id)).map((a) => ({ id: a.id, name: a.name, type: a.type, size: a.size, triangles: a.triangles, data: btoa(unescape(encodeURIComponent(JSON.stringify(files.get(a.id))))) })) });
    }
    if (path === "/bundle/import") {
      if (body?.format !== "dsh-planet-bundle") return json({ ok: false, errors: ["不是分享包"] }, 400);
      const out = { ok: true, presets: [], assets: [], warnings: [] };
      const idMap = new Map();
      for (const a of body.assets ?? []) {
        const localId = addAsset(a.name, JSON.parse(decodeURIComponent(escape(atob(a.data)))));
        if (a.id) idMap.set(a.id, localId);
        out.assets.push(localId);
      }
      const remapBp = (bp) => {
        const b = presetBlueprintCopy(bp);
        const mapId = (v) => (typeof v === "string" && idMap.has(v) ? idMap.get(v) : v);
        if (typeof b.landmark === "string") b.landmark = mapId(b.landmark);
        if (b.plan?.zones && typeof b.plan.zones === "object") {
          for (const spec of Object.values(b.plan.zones)) {
            if (Array.isArray(spec?.pool)) spec.pool = spec.pool.map(mapId);
          }
        }
        if (Array.isArray(b.anchors)) {
          b.anchors = b.anchors.map((a) => (a && typeof a === "object" ? { ...a, model: mapId(a.model) } : a));
        }
        if (Array.isArray(b.vignettes)) {
          b.vignettes = b.vignettes.map((v) => (v && Array.isArray(v.parts)
            ? { ...v, parts: v.parts.map((part) => (part && typeof part === "object" ? { ...part, model: mapId(part.model) } : part)) }
            : v));
        }
        if (b.replace?.houses) b.replace.houses = mapId(b.replace.houses);
        if (b.replace?.fillers) {
          for (const [k, v] of Object.entries(b.replace.fillers)) b.replace.fillers[k] = mapId(v);
        }
        if (b.replace?.infra) {
          for (const [k, v] of Object.entries(b.replace.infra)) b.replace.infra[k] = mapId(v);
        }
        if (b.replace?.works) {
          for (const [k, v] of Object.entries(b.replace.works)) b.replace.works[k] = mapId(v);
        }
        if (Array.isArray(b.placements)) {
          b.placements = b.placements.map((item) => item?.asset && idMap.has(item.asset) ? { ...item, asset: idMap.get(item.asset) } : item);
        }
        return b;
      };
      for (const p of body.presets ?? []) {
        let name = p.name, n = 2;
        while (presets.some((x) => x.name === name)) name = `${p.name} (${n++})`;
        const mf = normMadeFor(p.madeFor);
        const np = { id: `preset-${++pid}`, name, icon: p.icon ?? null, blueprint: remapBp(p.blueprint), ...(mf ? { madeFor: mf } : {}), at: Date.now(), by: "user" };
        presets.push(np);
        out.presets.push(np);
      }
      return json(out);
    }
    return json({ error: "not found" }, 404);
  }

  function putDraft(key, blueprint, by, note) {
    const d = drafts.get(key) ?? { blueprint: clone(records.get(key)?.current ?? { v: 2 }), baseRev: records.get(key)?.rev ?? 0, steps: [] };
    d.blueprint = clone(blueprint);
    d.at = Date.now();
    d.by = by;
    d.steps.push({ at: d.at, by, note: note ?? "", changed: Object.keys(blueprint ?? {}) });
    d.stepCount = (d.stepCount ?? 0) + 1;
    if (d.steps.length > 200) d.steps.shift();
    // (the real host checks an AI's step like the presets, lib/host-drafts.js; here: a sample to look at —
    // the towers' steps report problems, the others pass)
    if (by.startsWith("agent:")) {
      const towers = (blueprint?.placements ?? []).length;
      d.quality = towers >= 2
        ? { pass: false, at: d.at, levels: [1, 3, 6].map((level) => ({ level, pass: false })), problems: [`3 级：${towers - 1} 栋楼压在路上（如 placed:neon-tower）`, "6 级：空地约 22%（内置预设不超过 15%）"] }
        : { pass: true, at: d.at, levels: [1, 3, 6].map((level) => ({ level, pass: true })), problems: [] };
    }
    drafts.set(key, d);
    outcomes.delete(key);
    return { ok: true, step: d.steps.length, warnings: [] };
  }

  /** Pretend a DSH conversation reshapes an island in steps: the plan, then one model at a time. */
  function aiDraft(key, { ms = 2500 } = {}) {
    const base = clone(records.get(key)?.current ?? { v: 2 });
    const steps = [
      [{ ...base, v: 2, style: { houseStyle: "cyberpunk", biome: "city" } }, "换成赛博朋克城市"],
      [{ v: 2, style: { houseStyle: "cyberpunk", biome: "city" }, plan: { kind: "grid", turn: 20, density: 0.85, plaza: "big" }, coast: "seawall" }, "方格街区转 20°，大广场，混凝土海堤"],
    ];
    const towers = [[0.09, 0.02], [-0.08, 0.05], [0.02, -0.1]];
    let bp = steps[1][0];
    for (const [i, [x, z]] of towers.entries()) {
      bp = { ...bp, placements: [...(bp.placements ?? []), { asset: assets[1].id, x, z, yaw: i * 0.7, scale: 1 }] };
      steps.push([bp, `第 ${i + 1} 座霓虹塔`]);
    }
    bp = { ...bp, placements: [...bp.placements, { asset: lampId, x: 0.0, z: 0.07, yaw: 0, scale: 2 }] };
    steps.push([bp, "广场边一盏紫色灯箱"]);
    let i = 0;
    const tick = () => { if (i >= steps.length) return; putDraft(key, steps[i][0], "agent:harness", steps[i][1]); i++; setTimeout(tick, ms); };
    tick();
    return steps.length;
  }

  return {
    handles: (u) => u.startsWith("/api/dsh-planet/") && !/\/api\/dsh-planet\/(summaries|packs|probe|project-size|mods)/.test(u),
    async fetch(url, init = {}) {
      const u = new URL(url, globalThis.location?.href ?? "http://localhost/");
      const path = u.pathname.replace("/api/dsh-planet", "");
      let body = null;
      try { body = init.body ? JSON.parse(init.body) : null; } catch { /* */ }
      return route(path, (init.method ?? "GET").toUpperCase(), body, u);
    },
    aiDraft,
    state: () => ({ rev, records: Object.fromEntries(records), drafts: Object.fromEntries(drafts), presets: clone(presets), assets: clone(assets) }),
  };
}

/** The planets a pretend WSL plugin declares (?modPlanets=1, ?modPlanets=2 adds a second). */
export function fakeModPlanets(n = 1, at = Date.now()) {
  const list = [{ from: "dsh-wsl", key: "ubuntu", name: "WSL · Ubuntu", icon: null, order: 0, claim: { workspaceIds: [], posix: true, pathPrefixes: [] }, at }];
  if (n >= 2) list.push({ from: "dsh-wsl", key: "debian", name: "WSL · Debian", icon: "gear", order: -1, claim: { workspaceIds: [], posix: false, pathPrefixes: ["/home/mu/tower-defense"] }, at: at + 1 });
  return list;
}

/** GET /api/dsh-planet/mods/feed and /mods as the host answers them, with planets only (no notices). */
export function createFakeMods({ planets = [] } = {}) {
  const table = new Map(planets.map((p) => [`${p.from}\n${p.key}`, clone(p)]));
  let cursor = 1;
  return {
    handles: (u) => /^\/api\/dsh-planet\/mods(\/feed)?(\?|$)/.test(u),
    async fetch(url) {
      const u = new URL(url, globalThis.location?.href ?? "http://localhost/");
      if (u.pathname.endsWith("/feed")) return json({ cursor, items: [], state: { badges: {}, notes: {}, planets: [...table.values()].map(clone) } });
      const names = [...new Set([...table.values()].map((p) => p.from))];
      return json({ mods: names.map((name) => ({ name, enabled: true, lastSeenAt: Date.now(), counts: { notify: 0, bubble: 0, badge: 0, islandNote: 0, planet: 1 } })) });
    },
    /** like dshPlanet.planet (no validation beyond the shape) */
    planet(p) {
      const k = `${p.from}\n${p.key}`;
      table.set(k, { icon: null, order: 0, ...clone(p), claim: { workspaceIds: [], posix: false, pathPrefixes: [], ...p.claim }, at: table.get(k)?.at ?? Date.now() });
      cursor++;
      return true;
    },
    clearPlanet(from, key) { table.delete(`${from}\n${key}`); cursor++; return true; },
  };
}
