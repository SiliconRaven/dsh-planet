// The model library's pictures, the client's side (自定义 → 模型, CustomModels.jsx). A card asks for
// its picture only while it is on screen; a few are drawn at a time by the engine (rt.call
// "renderThumb", scene/thumbs.js: its own small renderer, a couple per frame), newest request first,
// and kept in memory and in IndexedDB (keyed by the asset id + its time, or the built-in id + style +
// build; at most IDB_MAX pictures, the least recently used go first). No engine yet: nothing is
// drawn, the card keeps its placeholder and asks again once the engine is there. Never throws.

// eslint-disable-next-line no-undef
const BUILD = typeof __BUILD_ID__ === "string" ? __BUILD_ID__ : "dev";
/** Bump when the pictures change look (scene/thumbs.js): every cached one is drawn again. */
const VERSION = 1;
const MEM_MAX = 500;
const MAX_RUNNING = 3;
const RETRY_MS = 1500;
const DB_NAME = "dsh-planet-thumbs", STORE = "thumbs";
const IDB_MAX = 360;
const URL_MAX = 240_000;
const DAY = 86_400_000;

const msg = (err) => { try { return String(err?.message ?? err).slice(0, 160); } catch { return "画不出来"; } };

/** The cache key of an item's picture: size "s" (cards, kept) or "l" (the detail view, memory only). */
export function thumbKey(item, size = "s") {
  return `v${VERSION}:${size}:${item.source === "builtin" ? `${BUILD}:` : ""}${item.thumbKey}`;
}

/** What the engine draws for an item at a size. */
export function thumbSpec(item, size = "s") {
  return size === "l" ? { ...item.thumb, w: 640, h: 480 } : { ...item.thumb };
}

// ---------------------------------------------------------------- memory

const mem = new Map(); // key → { url } | { error }
export const peekThumb = (key) => mem.get(key) ?? null;
function remember(key, entry) {
  mem.delete(key);
  mem.set(key, entry);
  while (mem.size > MEM_MAX) mem.delete(mem.keys().next().value);
}

// ---------------------------------------------------------------- IndexedDB

let dbp = null;
function db() {
  if (dbp) return dbp;
  dbp = new Promise((resolve) => {
    try {
      if (typeof indexedDB === "undefined" || !indexedDB) { resolve(null); return; }
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const s = req.result.createObjectStore(STORE, { keyPath: "k" });
        s.createIndex("t", "t");
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch { resolve(null); }
  });
  return dbp;
}

function store(d, mode) {
  try { return d.transaction(STORE, mode).objectStore(STORE); } catch { return null; }
}

async function idbGet(key) {
  const d = await db();
  const s = d && store(d, "readonly");
  if (!s) return null;
  return new Promise((resolve) => {
    try {
      const r = s.get(key);
      r.onsuccess = () => {
        const rec = r.result;
        if (!rec || typeof rec.url !== "string") { resolve(null); return; }
        // (used again: it moves to the back of the line for pruning, at most once a day)
        if (Date.now() - (rec.t ?? 0) > DAY) { const w = store(d, "readwrite"); try { w?.put({ ...rec, t: Date.now() }); } catch { /* */ } }
        resolve(rec.url);
      };
      r.onerror = () => resolve(null);
    } catch { resolve(null); }
  });
}

let pruneTimer = 0;
async function idbPut(key, url) {
  if (typeof url !== "string" || url.length > URL_MAX) return;
  const d = await db();
  const s = d && store(d, "readwrite");
  if (!s) return;
  try { s.put({ k: key, url, t: Date.now() }); } catch { return; }
  clearTimeout(pruneTimer);
  pruneTimer = setTimeout(prune, 4000);
}

/** Over IDB_MAX pictures: the least recently used go, down to 90 % of it. */
async function prune() {
  const d = await db();
  const s = d && store(d, "readwrite");
  if (!s) return;
  try {
    const c = s.count();
    c.onsuccess = () => {
      let extra = c.result - IDB_MAX;
      if (extra <= 0) return;
      extra += Math.floor(IDB_MAX * 0.1);
      const cur = s.index("t").openCursor();
      cur.onsuccess = () => {
        const k = cur.result;
        if (!k || extra-- <= 0) return;
        try { k.delete(); k.continue(); } catch { /* */ }
      };
    };
  } catch { /* a full or closed database: the pictures are drawn again next time */ }
}

// ---------------------------------------------------------------- the queue

const jobs = new Map(); // key → { key, spec, persist, subs: Set, state: "idb" | "queued" | "running" }
const waiting = [];     // queued keys, the newest request last (drawn first)
let running = 0;
let retry = 0;
let lastRt = null;

function finish(job, entry) {
  remember(job.key, entry);
  jobs.delete(job.key);
  if (entry.url && job.persist) idbPut(job.key, entry.url).catch(() => {});
  for (const cb of [...job.subs]) { try { cb(entry); } catch { /* the card's business */ } }
}

function pump(rt) {
  lastRt = rt;
  while (running < MAX_RUNNING && waiting.length) {
    const key = waiting.pop();
    const job = jobs.get(key);
    if (!job || job.state !== "queued") continue;
    let p = null;
    try { p = rt.call?.("renderThumb", job.spec) ?? null; } catch { p = null; }
    if (!p || typeof p.then !== "function") {
      // no engine (yet): ask again in a while, as long as someone still wants a picture
      waiting.push(key);
      clearTimeout(retry);
      retry = setTimeout(() => { retry = 0; if (waiting.length && lastRt) pump(lastRt); }, RETRY_MS);
      return;
    }
    job.state = "running";
    running++;
    p.then((url) => finish(job, typeof url === "string" && url.startsWith("data:image/") ? { url } : { error: "画不出来" }),
      (err) => finish(job, { error: msg(err) }))
      .finally(() => { running--; pump(rt); });
  }
}

/**
 * Want a picture: cb({ url } | { error }) once it is there (at once, from memory, when it is). The
 * returned function says it is not wanted any more (a card scrolled away: a picture not started
 * yet is not drawn).
 */
export function wantThumb(rt, key, spec, { persist = true } = {}, cb) {
  const had = mem.get(key);
  if (had) { try { cb(had); } catch { /* */ } return () => {}; }
  let job = jobs.get(key);
  if (!job) {
    job = { key, spec, persist, subs: new Set(), state: "idb" };
    jobs.set(key, job);
    const queue = () => {
      if (jobs.get(key) !== job || job.state !== "idb") return;
      job.state = "queued";
      waiting.push(key);
      pump(rt);
    };
    if (persist) idbGet(key).then((url) => { if (jobs.get(key) !== job) return; if (url) finish(job, { url }); else queue(); }, queue);
    else queue();
  } else if (job.state === "queued") {
    // (wanted again: to the front of the line)
    const i = waiting.indexOf(key);
    if (i >= 0) waiting.splice(i, 1);
    waiting.push(key);
  }
  job.subs.add(cb);
  return () => {
    job.subs.delete(cb);
    if (job.subs.size || job.state === "running") return;
    if (jobs.get(key) === job) jobs.delete(key);
    const i = waiting.indexOf(key);
    if (i >= 0) waiting.splice(i, 1);
  };
}

/** For the debug panel and the checks: what is going on. */
export const thumbStats = () => ({ mem: mem.size, jobs: jobs.size, waiting: waiting.length, running });

// ---------------------------------------------------------------- on screen

let io = null;
const watched = new Map(); // element → cb(visible)
/** Call cb(true / false) as el comes on / goes off screen (a little ahead of the scroll). → stop watching. */
export function watchVisible(el, cb) {
  if (!el) return () => {};
  if (typeof IntersectionObserver !== "function") { cb(true); return () => {}; }
  if (!io) {
    io = new IntersectionObserver((entries) => {
      for (const e of entries) { try { watched.get(e.target)?.(e.isIntersecting); } catch { /* */ } }
    }, { rootMargin: "160px 0px" });
  }
  watched.set(el, cb);
  io.observe(el);
  return () => { watched.delete(el); io?.unobserve(el); };
}
