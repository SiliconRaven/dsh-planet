// DOM overlay owned by the engine: island names; above each person a name tag and a bubble (M3a §4,
// by zoom level: overview only the urgent ones as an icon, island one line, close two); 「在家 n」 on
// houses; and rim markers pointing at waiting or failing people on the far side.
import { Vector3 } from "three";
import { BADGE, STATE_HEX, hashString } from "../shared/rules.js";

/** Bubble kinds, most important first (who keeps their bubble when two collide). */
const KIND_RANK = { ask: 0, error: 1, report: 2, mod: 3, work: 4, idle: 5, sleep: 6 };
const KIND_GLYPH = { ask: "!", error: "✕", report: "✓", mod: "✦" };
/**
 * Small talk for an idle person, by what they are doing (M3a §3; the user: idle people should say
 * something fun, not keep repeating their conversation's summary). Kaomoji and a few emoji.
 */
const CHATTER = {
  stroll: ["出来走走~", "风好舒服 (´▽`)", "绕岛一圈 🚶", "今天天气不错", "活动活动筋骨", "哼着小曲 ♪", "散步使我快乐", "这条路我熟 (｀・ω・´)"],
  fish: ["鱼呢？(・_・;)", "再等等…", "有了有了！🎣", "今天要空军了吗", "钓上来一只 bug 🐛", "鱼儿快上钩~", "稳住 (￣▽￣)ノ", "这条好大！"],
  sit: ["发会儿呆", "歇一歇~", "今天真安静", "(￣ω￣)", "放空中…", "喝口茶 🍵", "腿有点酸", "想想下一步 🤔"],
  sweep: ["扫一扫 🧹", "干干净净", "落叶真多", "整洁！✨", "扫地也是修行", "(ง •_•)ง"],
  water: ["多喝点水 💧", "快快长大 🌱", "开花啦 🌸", "今天也要好好长", "浇透一点~"],
  stretch: ["啊——", "伸个懒腰 (｡>﹏<｡)", "坐太久了", "咔嚓咔嚓", "活过来了！"],
  stargaze: ["那颗最亮 ⭐", "好多星星 ✨", "流星！快许愿！", "宇宙好大啊", "那颗是服务器吗"],
  chat: ["你听说了吗…", "哈哈哈 😂", "真的假的？！", "我跟你讲", "笑死", "下次一起修 bug", "(•̀ᴗ•́)و", "就这？", "嗯嗯！", "离谱 (ﾟДﾟ)"],
  treeRead: ["这本不错 📖", "看到哪了…", "嗯…有道理", "原来如此！", "再看一章就睡"],
  // M4: each style's own leisure (the place's activity, leisure.js)
  "arcade-cabinet": ["连招！", "这关好难 (╯°□°）╯", "新纪录！🎮", "再来一局", "Boss 来了"],
  "vr-station": ["画面跟着我转", "好像站在云上", "这关有点晕 (@_@)", "咦，有两个月亮"],
  "go-table": ["这步妙啊", "长考中…", "打劫！", "我认输…才怪", "(￣ー￣) 落子"],
  "bridge-rail": ["鱼好多 🐟", "小鱼钻进水草了", "水面起了个小圈", "在池边多待会儿"],
  "tea-pavilion": ["茶香飘过来了", "这杯有回甘 🍵", "在亭里听风", "再续杯热的"],
  "tea-table": ["好茶 🍵", "慢慢喝~", "一期一会", "再续一杯"],
  "sakura-bench": ["花瓣落到袖口啦", "樱花开满啦 🌸", "这边还有空位", "风一吹就下花雨"],
  "coffee-machine": ["续命咖啡 ☕", "再来一杯", "等实验结果中", "(｀・ω・´) 清醒了"],
  "chess-club": ["将军！♟", "这匹马真碍事", "我的车还在呢", "王车易位！", "容我再想想"],
  "basketball-hoop": ["三分！🏀", "空心入网", "差一点…", "看我扣篮"],
  "container-perch": ["这儿看得真远", "箱顶晒得暖暖的", "今天海上好静", "再坐五分钟 (￣▽￣)"],
  toast: ["干杯！🍺", "再来一杯", "敬星球！", "今天收工啦"],
  "archery-target": ["正中靶心！🎯", "差一点点！", "又擦着边啦", "这回掌声归我"],
  picnic: ["三明治真香 🥪", "晒太阳~", "野餐万岁", "蚂蚁别来"],
  "newspaper-bench": ["今天头版真热闹", "先找四格漫画", "翻过来还有一版", "报纸被风掀啦"],
  sunbathe: ["晒太阳 ☀", "海风好舒服", "(￣▽￣)~", "不想动了"],
  "guitar-corner": ["跟着海浪弹", "刚才那个音跑了", "熟悉的前奏 ♪", "再弹一小段"],
  sauna: ["好热好热 🔥", "蒸透了", "出来凉快一下", "再加点水"],
  "woodcutting-block": ["咔嚓，正好两半", "木头香香的", "又攒了一块柴", "今晚壁炉有柴啦"],
  tinker: ["齿轮又卡住了", "咔嗒咔嗒 ⚙", "马上就修好", "这个能转了！"],
  "gear-orrery": ["小星球转起来啦", "黄铜轮咔嗒响 ⚙", "这一圈还没转完", "这颗也有小岛吗？"],
  forage: ["找到一朵 🍄", "这朵能吃吗？", "今晚炖蘑菇", "好大一朵！"],
  "firefly-seat": ["一闪一闪的 ✨", "那只飞到蘑菇后面了", "数到第六只了", "它们在捉迷藏"],
};
/** Sleepers talk in their sleep, a line every ~9 s. */
const SLEEP_TALK = ["z z", "Zzz…", "(－_－) zzZ", "💤", "呼——噜——", "(˘ω˘) ｽﾔｧ", "梦到 bug 全修好了…", "五分钟…再睡五分钟", "z z z"];
/** An idle person's own summary (what they did): in the first 90 s after stopping, then 1 bubble in 5. */
const SUMMARY_FRESH_MS = 90000;
const SUMMARY_EVERY = 5;
const IDLE_SHOW = 6; // seconds an idle bubble stays up

/**
 * The bubble to show for a person: the model's `bubble` (M3a §6.1), or — until the model has it —
 * one made from M1's fields: state → kind, `line` → text.
 */
export function bubbleOf(p) {
  if (p.bubble) return p.bubble;
  // an idle person with nothing to report (the model's null) still says something now and then: small talk
  if (p.bubble === null) return p.state === "idle" && p.activity !== "doze" && !p.sub ? { kind: "idle", text: null, sticky: false } : null;
  switch (p.state) {
    case "waiting": return { kind: "ask", text: p.line ?? "", sticky: true };
    case "error": return { kind: "error", text: p.line ?? "", sticky: true };
    case "done": return { kind: "report", text: p.line ?? "", sticky: true };
    case "working": return { kind: "work", text: p.line ?? "", sticky: false };
    default: return p.activity === "doze" ? { kind: "sleep", text: "z", sticky: false } : { kind: "idle", text: null, sticky: false };
  }
}
const nameOf = (p) => (typeof p.name === "string" && p.name ? p.name : p.title ?? "");

const CSS = `
.dpl-lbl{position:absolute;left:0;top:0;will-change:transform;white-space:nowrap;pointer-events:none;
  font:600 12px/1.25 system-ui,-apple-system,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif;}
.dpl-isl{color:#fff;padding:3px 9px;border-radius:11px;background:rgba(9,14,34,.66);box-shadow:0 1px 6px rgba(0,0,0,.35);}
.dpl-isl small{font-weight:500;opacity:.72;margin-left:5px;font-size:10.5px;}
.dpl-isl .busy{display:inline-block;margin-left:6px;padding:0 6px;border-radius:8px;background:#4C9AFF;color:#fff;font-size:10.5px;}
.dpl-isl.raft{background:rgba(70,48,28,.7);}
.dpl-badge{display:flex;align-items:center;justify-content:center;min-width:17px;height:17px;padding:0 3px;box-sizing:border-box;border-radius:9px;
  color:#fff;font:700 10.5px/1 system-ui,sans-serif;box-shadow:0 0 0 1.5px rgba(255,255,255,.92),0 2px 5px rgba(0,0,0,.35);}
.dpl-badge.doze{background:rgba(154,165,184,.9)!important;box-shadow:none;color:#fff;font-style:italic;}
.dpl-badge.faint{opacity:.7;transform:scale(.85);}
.dpl-badge.sel{box-shadow:0 0 0 2.5px #fff,0 0 0 5px rgba(76,154,255,.55);}
.dpl-who{display:flex;flex-direction:column;align-items:center;gap:3px;}
.dpl-who .nm{color:#fff;font-size:10.5px;font-weight:650;letter-spacing:.02em;padding:1px 6px;border-radius:7px;background:rgba(9,14,34,.66);max-width:170px;overflow:hidden;text-overflow:ellipsis;}
.dpl-bub{position:relative;box-sizing:border-box;max-width:178px;padding:3px 8px 3px;border-radius:9px;font-size:11px;font-weight:560;line-height:1.32;
  overflow:hidden;text-overflow:ellipsis;white-space:nowrap;box-shadow:0 2px 6px rgba(0,0,0,.28);--tail:#4C9AFF;}
.dpl-bub.two{white-space:normal;max-width:212px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;word-break:break-all;}
.dpl-bubw{position:relative;display:flex;flex-direction:column;align-items:center;}
.dpl-bubw::after{content:"";width:0;height:0;border:4px solid transparent;border-bottom:0;border-top:5px solid var(--tail);margin-top:-1px;}
.dpl-bubw.k-sleep::after{display:none;}
.dpl-bubw{transition:opacity .5s ease,transform .5s ease;transform-origin:50% 100%;}
.dpl-bubw.k-idle{animation:dpl-pop .4s ease-out;}
.dpl-bubw.off{opacity:0;transform:translateY(3px) scale(.9);}
@keyframes dpl-pop{0%{opacity:0;transform:translateY(4px) scale(.85)}100%{opacity:1;transform:none}}
.dpl-bub .g{font-weight:800;margin-right:4px;}
.k-work .dpl-bub{background:#4C9AFF;color:#fff;}
.k-ask .dpl-bub{background:#FF9F1C;color:#fff;}
.k-error .dpl-bub{background:#FF5A5F;color:#fff;}
.k-report .dpl-bub{background:rgba(20,24,50,.9);color:#fff4d2;box-shadow:inset 0 0 0 1.5px #E8C15A,0 2px 8px rgba(0,0,0,.38);}
.k-idle .dpl-bub{background:rgba(255,255,255,.84);color:#26304a;}
.k-mod .dpl-bub{background:#7B61FF;color:#fff;}
.k-mod{--tail:#7B61FF;}
.dpl-who .mb{display:inline-block;margin-left:4px;padding:0 4px;border-radius:6px;font-size:9.5px;font-weight:700;background:#5b6b8f;color:#fff;}
.dpl-who .mb.good{background:#2f9e6a;}.dpl-who .mb.warn{background:#d9822b;}
.k-sleep .dpl-bub{background:none;box-shadow:none;color:#e6edff;font:italic 800 12px/1 system-ui,sans-serif;padding:0 3px;text-shadow:0 1px 3px rgba(0,0,0,.7);animation:dpl-z 2.6s ease-in-out infinite;}
.k-work{--tail:#4C9AFF;}.k-ask{--tail:#FF9F1C;}.k-error{--tail:#FF5A5F;}.k-report{--tail:#E8C15A;}.k-idle{--tail:rgba(255,255,255,.84);}
@keyframes dpl-z{0%{transform:translate(0,2px);opacity:.55}50%{transform:translate(2px,-3px);opacity:1}100%{transform:translate(0,2px);opacity:.55}}
.dpl-home{color:#fff;font-size:10px;font-weight:650;padding:1px 6px 1px 5px;border-radius:7px;background:rgba(70,48,28,.78);box-shadow:0 1px 4px rgba(0,0,0,.35);}
.dpl-mark{position:absolute;left:0;top:0;pointer-events:auto;cursor:pointer;display:flex;align-items:center;gap:4px;padding:3px 8px 3px 4px;border-radius:13px;
  background:rgba(9,14,34,.78);color:#fff;font:600 11px/1 system-ui,sans-serif;box-shadow:0 2px 8px rgba(0,0,0,.4);border:0;}
.dpl-mark:hover{background:rgba(30,40,80,.9);}
.dpl-mark .arr{width:0;height:0;border:5px solid transparent;border-left:7px solid #fff;margin-left:2px;}
`;

const v = new Vector3();
const camDir = new Vector3();
const right = new Vector3();
const upv = new Vector3();

export function createLabels(root, { onMarker }) {
  const layer = document.createElement("div");
  layer.style.cssText = "position:absolute;inset:0;pointer-events:none;overflow:hidden;";
  const style = document.createElement("style");
  style.textContent = CSS;
  layer.appendChild(style);
  root.appendChild(layer);

  /** id → { el, w, h, text } */
  const islandEls = new Map();
  const personEls = new Map();
  const markerEls = new Map();
  let placedIslandRects = [];

  function setIslands(list) {
    const keep = new Set();
    for (const i of list) {
      if (i.kind === "empty") continue;
      keep.add(i.id);
      let e = islandEls.get(i.id);
      if (!e) {
        const el = document.createElement("div");
        el.className = "dpl-lbl dpl-isl";
        layer.appendChild(el);
        e = { el, key: "" };
        islandEls.set(i.id, e);
      }
      // (on a plugin's planet the planet already says where the island is: no 「WSL」 tag there)
      const wsl = Boolean(i.wsl) && (i.planet == null || i.planet === "home");
      const key = `${i.title}|${wsl}|${i.busy}|${i.kind}|${i.residents}`;
      if (key !== e.key) {
        e.key = key;
        e.el.className = `dpl-lbl dpl-isl${i.kind === "raft" ? " raft" : ""}`;
        e.el.innerHTML = "";
        e.el.append(document.createTextNode(i.kind === "raft" ? `${i.title} · ${i.residents}` : i.title));
        if (wsl) { const s = document.createElement("small"); s.textContent = "WSL"; e.el.append(s); }
        if (i.busy > 0) { const s = document.createElement("span"); s.className = "busy"; s.textContent = `${i.busy} 在忙`; e.el.append(s); }
        e.w = 0;
      }
      e.priority = (i.busy > 0 ? 1000 : 0) + i.residents;
    }
    for (const [id, e] of islandEls) if (!keep.has(id)) { e.el.remove(); islandEls.delete(id); }
  }

  function setPeople(list) {
    const keep = new Set();
    for (const p of list) {
      keep.add(p.id);
      let e = personEls.get(p.id);
      if (!e) {
        const el = document.createElement("div");
        el.className = "dpl-lbl dpl-who";
        const t = document.createElement("div"); t.className = "nm";
        const w = document.createElement("div"); w.className = "dpl-bubw";
        const l = document.createElement("div"); l.className = "dpl-bub";
        const lg = document.createElement("span"); lg.className = "g";
        const lt = document.createElement("span");
        l.append(lg, lt);
        w.append(l);
        const b = document.createElement("div"); b.className = "dpl-badge";
        el.append(t, w, b);
        layer.appendChild(el);
        e = { el, t, w, l, lg, lt, b, key: "", seed: hashString(p.id), sizes: new Map(), shown: "" };
        personEls.set(p.id, e);
      }
      const bub = bubbleOf(p);
      const kind = bub && KIND_RANK[bub.kind] !== undefined ? bub.kind : null;
      const glyph = kind === "work" ? (p.badge && BADGE[p.badge] ? BADGE[p.badge].glyph : "") : KIND_GLYPH[kind] ?? "";
      // (chips from other plugins, by the name: decision 64)
      const chips = Array.isArray(p.modBadges) ? p.modBadges : [];
      const chipKey = chips.map((c) => `${c.glyph}${c.text}${c.tone}`).join(",");
      const key = `${p.badge}|${nameOf(p)}|${kind}|${bub?.text ?? ""}|${glyph}|${chipKey}`;
      if (key !== e.key) {
        e.key = key;
        e.t.textContent = nameOf(p);
        for (const c of chips) {
          const m = document.createElement("span");
          m.className = `mb ${c.tone === "good" || c.tone === "warn" ? c.tone : ""}`;
          m.textContent = c.text ? `${c.glyph} ${c.text}` : c.glyph;
          e.t.append(m);
        }
        e.lg.textContent = glyph;
        e.lg.style.display = glyph ? "" : "none";
        const bd = p.badge ? BADGE[p.badge] : null;
        e.b.textContent = bd ? bd.glyph : "";
        e.b.style.background = bd ? bd.hex : "transparent";
        e.b.classList.toggle("doze", p.badge === "doze");
        e.sizes.clear();
      }
      e.p = p;
      e.kind = kind;
      e.text = bub?.text ?? null;
      e.sticky = !!bub?.sticky || kind === "ask" || kind === "error" || kind === "report" || kind === "mod";
    }
    for (const [id, e] of personEls) if (!keep.has(id)) { e.el.remove(); personEls.delete(id); }
  }

  /** 「在家 n」 tags: [{ key, islandId, house, n, pos: Vector3 (world, above the roof) }] */
  const homeEls = new Map();
  function setHomes(list) {
    const keep = new Set();
    for (const h of list) {
      keep.add(h.key);
      let e = homeEls.get(h.key);
      if (!e) {
        const el = document.createElement("div");
        el.className = "dpl-lbl dpl-home";
        layer.appendChild(el);
        e = { el, n: -1 };
        homeEls.set(h.key, e);
      }
      if (e.n !== h.n) { e.n = h.n; e.el.textContent = `⌂ 在家 ${h.n}`; e.w = 0; }
      e.h = h;
    }
    for (const [k, e] of homeEls) if (!keep.has(k)) { e.el.remove(); homeEls.delete(k); }
  }

  /** What the idle bubble says right now and whether it is up (it pops up now and then). */
  function idleState(e, now) {
    const chatting = e.p.job === "chat";
    const cycle = chatting ? 7 : 16 + (e.seed % 15);
    const phase = ((e.seed >>> 4) % 1000) / 1000 * cycle + (chatting ? ((e.seed >>> 2) % 2) * 3.5 : 0);
    const k = Math.floor((now + phase) / cycle);
    const into = (now + phase) - k * cycle, show = chatting ? 3.2 : IDLE_SHOW;
    const up = into < show, fading = up && into > show - 0.55;
    // (what they did now and then — right after stopping, then every SUMMARY_EVERY-th bubble —
    // otherwise small talk about what they are doing now)
    const fresh = Number.isFinite(e.p.updatedAt) && Date.now() - e.p.updatedAt < SUMMARY_FRESH_MS;
    const h = hashString(`${e.p.id}|${k}`);
    let text = e.text && !chatting && (fresh || (h >>> 7) % SUMMARY_EVERY === 0) ? e.text : null;
    if (!text) {
      const list = CHATTER[e.p.job] ?? CHATTER.sit;
      text = list[(h >>> 3) % list.length];
    }
    return { up, fading, text };
  }

  function marker(islandId, info) {
    let e = markerEls.get(islandId);
    if (!e) {
      const el = document.createElement("button");
      el.className = "dpl-mark";
      el.type = "button";
      el.addEventListener("click", (ev) => { ev.stopPropagation(); onMarker?.(islandId); });
      el.addEventListener("pointerdown", (ev) => ev.stopPropagation());
      const b = document.createElement("span"); b.className = "dpl-badge";
      const t = document.createElement("span");
      const arr = document.createElement("span"); arr.className = "arr";
      el.append(b, t, arr);
      layer.appendChild(el);
      e = { el, b, t, arr, key: "" };
      markerEls.set(islandId, e);
    }
    const key = `${info.badge}|${info.count}|${info.title}`;
    if (e.key !== key) {
      e.key = key;
      e.b.textContent = BADGE[info.badge].glyph;
      e.b.style.background = BADGE[info.badge].hex;
      e.t.textContent = `${info.title}${info.count > 1 ? ` ×${info.count}` : ""}`;
      e.el.title = `${info.title}：${info.count} 个${info.badge === "waiting" ? "在等你" : "出错"}（点一下转过去）`;
    }
    return e;
  }

  const hide = (el) => { if (el.style.visibility !== "hidden") el.style.visibility = "hidden"; };
  const show = (el) => { if (el.style.visibility !== "visible") el.style.visibility = "visible"; };

  /**
   * ctx: { camera, width, height, mode, focusIslandId, zoom ('far'|'island'|'close'), islandInfo(id) → { top: Vector3, dir: Vector3 },
   *        anchorOf(id, out) → Vector3|null, hoverId, selectedId, reserve: [{x,y,w,h}] }
   */
  function update(ctx) {
    const { camera, width, height } = ctx;
    const camPos = camera.position;
    const camLen = camPos.length();
    camDir.copy(camPos).normalize();
    const visibleOnSphere = (p, margin = 0.02) => {
      // a point on/near the sphere is in view when it is in front of the horizon plane
      return p.dot(camPos) > p.lengthSq() + margin;
    };
    const toScreen = (p, out) => {
      v.copy(p).project(camera);
      out.x = (v.x * 0.5 + 0.5) * width;
      out.y = (-v.y * 0.5 + 0.5) * height;
      out.z = v.z;
      return out;
    };
    const sp = { x: 0, y: 0, z: 0 };

    right.setFromMatrixColumn(camera.matrixWorld, 0);
    upv.setFromMatrixColumn(camera.matrixWorld, 1);
    const hits = (a, b, pad = 0) => a.x < b.x + b.w + pad && a.x + a.w + pad > b.x && a.y < b.y + b.h + pad && a.y + a.h + pad > b.y;
    const reserve = ctx.reserve ?? [];
    const blocked = (r) => reserve.some((b) => hits(r, b));
    const inside = (r) => r.x >= 2 && r.y >= 2 && r.x + r.w <= width - 2 && r.y + r.h <= height - 2;

    // 1. where each person is on screen this frame
    for (const e of personEls.values()) {
      const a = ctx.anchorOf(e.p.id, v);
      e.on = false;
      if (!a || !visibleOnSphere(a, 0.01)) continue;
      toScreen(a, sp);
      if (sp.z > 1) continue;
      e.sx = sp.x; e.sy = sp.y; e.on = true;
    }
    // badges that island names must not cover
    const urgent = [];
    for (const e of personEls.values()) {
      if (e.on && (e.p.badge === "waiting" || e.p.badge === "error" || e.p.badge === "done")) urgent.push(ctx.zoom === "far" ? { x: e.sx - 10, y: e.sy - 20, w: 20, h: 20 } : { x: e.sx - 60, y: e.sy - 44, w: 120, h: 44 });
    }

    // 2. island names: just below the island, pushed below urgent badges, never under the UI
    const down = new Vector3();
    const bottom = new Vector3();
    const sb = { x: 0, y: 0, z: 0 };
    placedIslandRects = [];
    const order = [...islandEls.entries()].sort((a, b) => b[1].priority - a[1].priority);
    for (const [id, e] of order) {
      const info = ctx.islandInfo(id);
      e.visible = false;
      if (!info || !visibleOnSphere(info.top, 0.015) || (ctx.mode === "island" && ctx.focusIslandId !== id && ctx.zoom === "close")) { hide(e.el); continue; }
      toScreen(info.ground ?? info.top, sp);
      down.copy(upv).negate().addScaledVector(info.dir, upv.dot(info.dir));
      if (down.lengthSq() < 1e-6) down.copy(right);
      bottom.copy(info.ground ?? info.top).addScaledVector(down.normalize(), (info.r ?? 0.15) * 1.1);
      toScreen(bottom, sb);
      if (sp.z > 1) { hide(e.el); continue; }
      if (!e.w) { e.w = e.el.offsetWidth || 80; e.h = e.el.offsetHeight || 20; }
      const rect = { x: sp.x - e.w / 2, y: Math.max(sb.y, sp.y + 8) + 2, w: e.w, h: e.h, id };
      for (const u of urgent) if (hits(rect, u, 1)) rect.y = u.y + u.h + 3;
      if (!inside(rect) || blocked(rect) || placedIslandRects.some((r) => hits(rect, r, 3))) { hide(e.el); continue; }
      placedIslandRects.push(rect);
      e.el.style.transform = `translate(${rect.x.toFixed(1)}px,${rect.y.toFixed(1)}px)`;
      show(e.el);
      e.visible = true;
    }

    // 3. rim markers for waiting / error people whose island is out of sight: slide along the
    //    rim until clear of the UI, island names and each other; the arrow points outward
    const groups = new Map();
    for (const e of personEls.values()) {
      const p = e.p;
      if (p.badge !== "waiting" && p.badge !== "error") continue;
      const g = groups.get(p.islandId) ?? { badge: p.badge, count: 0, title: p.islandTitle ?? "" };
      if (p.badge === "waiting") g.badge = "waiting";
      g.count++;
      groups.set(p.islandId, g);
    }
    const center = toScreen(new Vector3(), { x: 0, y: 0, z: 0 });
    const tanHalf = Math.tan((camera.fov * Math.PI) / 360);
    const pr = (ctx.planetR ?? 1) * 1.02;
    const rimPx = ((height / 2) / tanHalf) * (pr / Math.sqrt(Math.max(1e-3, camLen * camLen - pr * pr)));
    const usedMarkers = [];
    for (const [islandId, e] of markerEls) if (!groups.has(islandId)) { e.el.remove(); markerEls.delete(islandId); }
    for (const [islandId, g] of groups) {
      const info = ctx.islandInfo(islandId);
      if (!info) continue;
      const e = marker(islandId, g);
      if (ctx.mode !== "overview") { hide(e.el); continue; }
      let inView = visibleOnSphere(info.top, 0.02);
      toScreen(info.top, sp);
      if (inView && (sp.z > 1 || sp.x < 20 || sp.x > width - 20 || sp.y < 20 || sp.y > height - 20)) inView = false;
      if (inView) { hide(e.el); continue; }
      if (!e.w) { e.w = e.el.offsetWidth || 90; e.h = e.el.offsetHeight || 24; }
      const dx = info.dir.dot(right), dy = info.dir.dot(upv);
      const a0 = Math.atan2(-dy, dx); // screen angle, y down
      let best = null;
      for (let k = 0; k <= 28 && !best; k++) {
        const a = a0 + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.09;
        const reach = rimPx + 6 + (e.w / 2) * Math.abs(Math.cos(a)) + (e.h / 2) * Math.abs(Math.sin(a));
        const r = { x: center.x + Math.cos(a) * reach - e.w / 2, y: center.y + Math.sin(a) * reach - e.h / 2, w: e.w, h: e.h };
        if (!inside(r) || blocked(r) || placedIslandRects.some((q) => hits(r, q, 2)) || usedMarkers.some((q) => hits(r, q, 3))) continue;
        best = { r, a };
      }
      if (!best) { hide(e.el); continue; }
      usedMarkers.push(best.r);
      const snap = Math.round(best.a / (Math.PI / 4)) * (Math.PI / 4);
      e.arr.style.transform = `rotate(${snap.toFixed(3)}rad)`;
      e.el.style.transform = `translate(${best.r.x.toFixed(1)}px,${best.r.y.toFixed(1)}px)`;
      show(e.el);
    }

    // 4. people, most important first (请示 > 出事 > 交差 > 干活 > 歇着 > 睡觉). Far view: only the urgent
    //    ones, as an icon; identical icons that pile up merge into one "×n". Island view (the focused
    //    island): a name tag over a one-line bubble; close: up to two lines. A bubble that would cover a
    //    more important one is dropped (its name tag first); urgent ones move up instead and always
    //    show. Idle bubbles pop up now and then and fade. Nothing under the UI unless hovered/selected.
    const now = performance.now() / 1000;
    const placedBadges = [];
    const placedText = [...placedIslandRects, ...usedMarkers];
    const rankOf = (e) => (e.kind ? KIND_RANK[e.kind] : 7);
    const ordered = [...personEls.entries()].sort((a, b) => rankOf(a[1]) - rankOf(b[1]));
    for (const [, e] of ordered) e.count = 1;
    const far = ctx.zoom === "far";
    const NAME_H = 18;
    for (const [id, e] of ordered) {
      const p = e.p;
      if (!e.on) { hide(e.el); e.shown = ""; continue; }
      const hot = id === ctx.hoverId || id === ctx.selectedId;
      const focused = ctx.mode === "island" && ctx.focusIslandId === p.islandId;
      const urgent = e.kind === "ask" || e.kind === "error" || e.kind === "report";
      const near = (focused && !far) || hot;
      const showBadge = !near && urgent && Boolean(p.badge) && BADGE[p.badge] !== undefined;
      let nameOn = near;
      let bubOn = near && e.kind !== null;
      const two = ctx.zoom === "close" || hot;
      let text = e.text, up = true;
      if (bubOn && e.kind === "idle") {
        // up now and then (and while hovered or selected), fading out at the end; otherwise no bubble at all
        const st = idleState(e, now);
        if (!st.up && !hot) bubOn = false;
        up = !st.fading || hot;
        text = st.text;
      }
      if (bubOn && e.kind === "sleep") text = SLEEP_TALK[(hashString(`${e.p.id}|${Math.floor((now + (e.seed % 9)) / 9)}`) >>> 3) % SLEEP_TALK.length];
      if (bubOn && !text) bubOn = false;
      if (!showBadge && !nameOn && !bubOn) { hide(e.el); e.shown = ""; continue; }
      if (showBadge && !hot) {
        const bRect = { x: e.sx - 9, y: e.sy - 18, w: 18, h: 18 };
        if (blocked(bRect)) { hide(e.el); e.shown = ""; continue; }
        const twin = placedBadges.find((b) => Math.abs(b.x - e.sx) < 15 && Math.abs(b.y - e.sy) < 15);
        if (twin && twin.badge === p.badge) { twin.e.count++; hide(e.el); e.shown = ""; continue; }
      }
      // content and size (measured once per variant)
      if (bubOn && e.lt.textContent !== text) e.lt.textContent = text;
      const kindClass = `dpl-bubw k-${e.kind ?? "work"}${up ? "" : " off"}`;
      if (e.w.className !== kindClass) e.w.className = kindClass;
      if (e.l.classList.contains("two") !== two) e.l.classList.toggle("two", two);
      let lift = 0;
      if (nameOn || bubOn) {
        const variant = `${nameOn}|${bubOn}|${two}|${bubOn ? text : ""}`;
        e.t.style.display = nameOn ? "" : "none";
        e.w.style.display = bubOn ? "" : "none";
        e.b.style.display = "none";
        let size = e.sizes.get(variant);
        if (!size) {
          if (e.sizes.size > 12) e.sizes.clear();
          size = [e.el.offsetWidth || 80, e.el.offsetHeight || 36];
          e.sizes.set(variant, size);
        }
        const [w, h] = size;
        let rect = { x: e.sx - w / 2, y: e.sy - h, w, h };
        if (!hot) {
          if (blocked(rect) && !urgent) { hide(e.el); e.shown = ""; continue; }
          const clash = (r) => placedText.some((q) => hits(r, q, 1));
          if (clash(rect)) {
            if (urgent) {
              for (let k = 1; k <= 3 && clash(rect); k++) { lift = k * 14; rect = { x: rect.x, y: e.sy - h - lift, w, h }; }
            } else if (nameOn && bubOn && !clash({ x: rect.x, y: rect.y + NAME_H, w, h: h - NAME_H })) {
              nameOn = false; // keep the bubble, drop the name tag
              e.t.style.display = "none";
              rect = { x: rect.x, y: rect.y + NAME_H, w, h: h - NAME_H };
            } else { hide(e.el); e.shown = ""; continue; }
          }
          placedText.push(rect);
        }
        e.shown = `${nameOn ? "name" : ""}${bubOn ? (up ? "+bubble" : "+bubble(off)") : ""}`;
      } else {
        e.t.style.display = "none";
        e.w.style.display = "none";
        e.b.style.display = "";
        placedBadges.push({ x: e.sx, y: e.sy, r: { x: e.sx - 9, y: e.sy - 18, w: 18, h: 18 }, badge: p.badge, e });
        e.shown = "icon";
      }
      e.b.classList.toggle("sel", id === ctx.selectedId);
      e.el.style.zIndex = hot ? "4" : urgent ? "3" : nameOn || bubOn ? "2" : "1";
      e.el.style.transform = `translate(${e.sx.toFixed(1)}px,${(e.sy - lift).toFixed(1)}px) translate(-50%,-100%)`;
      show(e.el);
    }
    for (const b of placedBadges) {
      const glyph = BADGE[b.badge]?.glyph ?? "";
      const text = b.e.count > 1 ? `${glyph}×${b.e.count}` : glyph;
      if (b.e.b.textContent !== text) b.e.b.textContent = text;
    }

    // 5. 「在家 n」 over houses with people at home: the focused island, island or close view
    const hp = { x: 0, y: 0, z: 0 };
    for (const e of homeEls.values()) {
      const h = e.h;
      if (ctx.mode !== "island" || ctx.focusIslandId !== h.islandId || far || !visibleOnSphere(h.pos, 0.005)) { hide(e.el); continue; }
      toScreen(h.pos, hp);
      if (hp.z > 1) { hide(e.el); continue; }
      if (!e.w) { e.w = e.el.offsetWidth || 56; e.ht = e.el.offsetHeight || 16; }
      const rect = { x: hp.x - e.w / 2, y: hp.y - e.ht, w: e.w, h: e.ht };
      if (!inside(rect) || blocked(rect) || placedText.some((q) => hits(rect, q, 1))) { hide(e.el); continue; }
      placedText.push(rect);
      e.el.style.transform = `translate(${rect.x.toFixed(1)}px,${rect.y.toFixed(1)}px)`;
      show(e.el);
    }
  }

  return {
    setIslands, setPeople, setHomes, update,
    /** Debug: what each person's label shows now. */
    people: () => [...personEls.entries()].map(([id, e]) => ({ id, shown: e.shown, kind: e.kind, text: e.lt.textContent, name: e.t.textContent })),
    islandRects: () => placedIslandRects.slice(),
    markers: () => [...markerEls.entries()].filter(([, e]) => e.el.style.visibility === "visible").map(([id, e]) => ({ islandId: id, rect: e.el.getBoundingClientRect() })),
    count: () => layer.childElementCount,
    dispose() { layer.remove(); },
  };
}

export const STATE_COLOR = STATE_HEX;
