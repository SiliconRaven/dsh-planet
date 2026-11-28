// First-time planet onboarding (6 concise steps): persistence, HUD state helpers, and pure
// viewport-clamped popover layout (tested in test/onboarding.test.js).
import { hud, setHud } from "./hudStore.js";

export const ONBOARDING_KEY = "dsh-planet:onboarding:v1";

export const ONBOARDING_STEPS = [
  {
    id: "islands",
    title: "岛 = 项目",
    body: "一座岛就是一个项目工作区。对话变多、写得越多，岛就会跟着长大升级。",
    selectors: [],
    preferred: "stage",
  },
  {
    id: "alerts",
    title: "小人 = 对话 & 通报",
    body: "一个小人代表一个对话，头顶气泡显示正在干什么。请示、有话问你或交差时，右上角「通报」会提醒你。",
    selectors: ['[data-tour="alerts"]'],
    preferred: "left",
  },
  {
    id: "roster",
    title: "看详情 & 小人管理",
    body: "点小人直接看对话，点岛看岛的详情。左边「小人管理」可以按岛找人、筛选状态。",
    selectors: ['[data-tour="roster"]'],
    preferred: "right",
  },
  {
    id: "custom",
    title: "自定义",
    body: "点「自定义」给这座岛换一套预设：风格、形状、街道和海岸一起换。也能换配色，或者回到以前的版本。",
    selectors: ['[data-tour="custom"]'],
    preferred: "bottom",
  },
  {
    id: "modes",
    title: "查看 / 自由视角",
    body: "按 I 点建筑看详情。底部「自由视角」打开后可以右键平移、自由俯仰。",
    selectors: ['[data-tour="inspect-build"]', '[data-tour="freecam"]'],
    highlightSelectors: ['[data-tour="inspect-build"]', '[data-tour="freecam"]'],
    preferred: "bottom",
    fallbackPreferred: "top",
  },
  {
    id: "settings",
    title: "设置",
    body: "右上角「设置」能切换群岛或大陆布局，也能调居民名单、自由人和省电模式。",
    selectors: ['[data-tour="settings"]'],
    preferred: "bottom",
  },
];

function defaultStorage() {
  try {
    return typeof window !== "undefined" ? window.localStorage : null;
  } catch {
    return null;
  }
}

/** Whether the user has already completed or skipped the onboarding tour. */
export function hasSeenOnboarding(storage = defaultStorage()) {
  try {
    const raw = storage?.getItem?.(ONBOARDING_KEY);
    if (raw == null || raw === "" || raw === "0" || raw === "false") return false;
    return true;
  } catch {
    return false;
  }
}

/** Persist that the onboarding tour has been seen; safe in private mode or without localStorage. */
export function markOnboardingSeen(storage = defaultStorage()) {
  try {
    if (!storage || typeof storage.setItem !== "function") return false;
    storage.setItem(ONBOARDING_KEY, "1");
    return true;
  } catch {
    return false;
  }
}

/** Clear the persisted onboarding mark (mostly for tests / dev reset). */
export function clearOnboardingSeen(storage = defaultStorage()) {
  try {
    storage?.removeItem?.(ONBOARDING_KEY);
    return true;
  } catch {
    return false;
  }
}

/** Current onboarding step index (0..5), or null when closed. */
export function onboardingStep(rt) {
  const s = hud(rt).onboarding;
  return Number.isInteger(s) && s >= 0 && s < ONBOARDING_STEPS.length ? s : null;
}

/**
 * Initialize onboarding once per runtime when the planet page mounts:
 * opens at step 0 on the very first visit, otherwise stays closed (null).
 */
export function initOnboarding(rt, storage = defaultStorage()) {
  const s = hud(rt);
  if (s.onboarding !== undefined) return onboardingStep(rt);
  const next = hasSeenOnboarding(storage) ? null : 0;
  setHud(rt, { onboarding: next });
  return next;
}

/** Re-open onboarding from step 0 (e.g. from the Settings menu), closing open popovers first. */
export function openOnboarding(rt) {
  setHud(rt, { pop: null, keys: false, finder: false, onboarding: 0 });
  return 0;
}

/** Dismiss onboarding (skip or complete) and remember it in storage. */
export function closeOnboarding(rt, storage = defaultStorage()) {
  markOnboardingSeen(storage);
  if (hud(rt).onboarding !== null) setHud(rt, { onboarding: null });
  return null;
}

export const skipOnboarding = closeOnboarding;
export const finishOnboarding = closeOnboarding;

/** Advance to the next step, or finish & persist on the last step. */
export function advanceOnboarding(rt, storage = defaultStorage()) {
  const cur = onboardingStep(rt);
  if (cur === null) return null;
  if (cur + 1 >= ONBOARDING_STEPS.length) return finishOnboarding(rt, storage);
  setHud(rt, { onboarding: cur + 1 });
  return cur + 1;
}

/** Step backward by one step (stays at 0 on the first step). */
export function prevOnboarding(rt) {
  const cur = onboardingStep(rt);
  if (cur === null) return null;
  const next = Math.max(0, cur - 1);
  setHud(rt, { onboarding: next });
  return next;
}

const clamp = (v, lo, hi) => (hi < lo ? lo : Math.max(lo, Math.min(hi, v)));

function rectsOverlap(a, b) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

function isTargetVisible(target, viewport) {
  if (!target || !(target.w > 1) || !(target.h > 1)) return false;
  if (!(viewport?.w > 0) || !(viewport?.h > 0)) return false;
  return target.x + target.w > 2 && target.y + target.h > 2 && target.x < viewport.w - 2 && target.y < viewport.h - 2;
}

const SIDE_ORDERS = {
  bottom: ["bottom", "top", "left", "right"],
  top: ["top", "bottom", "right", "left"],
  left: ["left", "bottom", "top", "right"],
  right: ["right", "bottom", "top", "left"],
};

/**
 * Compute viewport-safe coordinates and arrow offset for the onboarding card.
 *
 * Returns:
 *   { mode: "center" | "stage" | "anchored", side: "top"|"bottom"|"left"|"right"|null,
 *     x, y, width, arrow: number|null }
 */
export function computeTourLayout({
  viewport,
  card,
  target = null,
  preferred = "bottom",
  avoidRects = [],
  gap = 14,
  pad = 12,
  arrowPad = 22,
  bottomDockReserve = 66,
}) {
  const vw = Math.max(120, Math.round(viewport?.w || 0));
  const vh = Math.max(120, Math.round(viewport?.h || 0));
  const maxW = Math.max(120, vw - pad * 2);
  const cw = Math.min(Math.round(card?.w || 312), maxW);
  const ch = Math.min(Math.round(card?.h || 156), Math.max(80, vh - pad * 2));

  const centerLayout = (mode = "center") => {
    const x = clamp(Math.round((vw - cw) / 2), pad, vw - cw - pad);
    const maxStageY = Math.max(pad, vh - ch - bottomDockReserve);
    const rawY = mode === "stage" && vh >= 480
      ? Math.round(vh * 0.68 - ch / 2)
      : Math.round((vh - ch) / 2);
    const y = clamp(rawY, pad, mode === "stage" ? maxStageY : vh - ch - pad);
    return { mode, side: null, x, y, width: cw, arrow: null };
  };

  if (preferred === "center" || preferred === "stage" || !isTargetVisible(target, { w: vw, h: vh })) {
    return centerLayout(preferred === "stage" && !target ? "stage" : "center");
  }

  // Clamp visible portion of target inside viewport so arrows never point off-screen.
  const tx0 = clamp(target.x, 0, vw);
  const ty0 = clamp(target.y, 0, vh);
  const tx1 = clamp(target.x + target.w, 0, vw);
  const ty1 = clamp(target.y + target.h, 0, vh);
  const t = { x: tx0, y: ty0, w: Math.max(1, tx1 - tx0), h: Math.max(1, ty1 - ty0) };

  const ax = t.x + t.w / 2;
  // For tall targets (like the left Roster or right Alerts panel), anchor near the top header.
  const ay = t.h > 140 ? t.y + Math.min(t.h / 2, 34) : t.y + t.h / 2;
  // Side-anchored cards pointing at elements below the TopBar should stay below the TopBar too.
  const sideMinY = t.y >= 52 ? Math.max(pad, Math.min(t.y, 58)) : pad;

  const order = SIDE_ORDERS[preferred] ?? SIDE_ORDERS.bottom;
  const targetKeepout = { x: t.x - 4, y: t.y - 4, w: t.w + 8, h: t.h + 8 };

  for (const side of order) {
    let x, y;
    if (side === "bottom") {
      x = clamp(ax - cw / 2, pad, vw - cw - pad);
      y = t.y + t.h + gap;
    } else if (side === "top") {
      x = clamp(ax - cw / 2, pad, vw - cw - pad);
      y = t.y - gap - ch;
    } else if (side === "right") {
      x = t.x + t.w + gap;
      y = clamp(t.h > 140 ? t.y : ay - ch / 2, sideMinY, vh - ch - pad);
    } else {
      x = t.x - gap - cw;
      y = clamp(t.h > 140 ? t.y : ay - ch / 2, sideMinY, vh - ch - pad);
    }

    // For top/bottom cards, gently nudge horizontally away from soft avoid rects (e.g. open Roster)
    // while keeping the arrow connected to the target's horizontal span.
    if ((side === "bottom" || side === "top") && avoidRects.length) {
      for (const av of avoidRects) {
        if (!av || !(av.w > 0) || !(av.h > 0)) continue;
        if (!rectsOverlap({ x, y, w: cw, h: ch }, av)) continue;
        const shiftRight = av.x + av.w + 12;
        const shiftLeft = av.x - cw - 12;
        const hitsTargetSpan = (candX) => candX + arrowPad <= t.x + t.w && candX + cw - arrowPad >= t.x;
        if (shiftRight + cw <= vw - pad && hitsTargetSpan(shiftRight)) {
          x = shiftRight;
        } else if (shiftLeft >= pad && hitsTargetSpan(shiftLeft)) {
          x = shiftLeft;
        }
      }
    }

    const fitsViewport = x >= pad - 0.5 && y >= pad - 0.5 && x + cw <= vw - pad + 0.5 && y + ch <= vh - pad + 0.5;
    if (!fitsViewport) continue;

    const cardBox = { x, y, w: cw, h: ch };
    if (rectsOverlap(cardBox, targetKeepout)) continue;

    const rx = Math.round(clamp(x, pad, vw - cw - pad));
    const ry = Math.round(clamp(y, pad, vh - ch - pad));
    const arrow = (side === "bottom" || side === "top")
      ? Math.round(clamp(ax - rx, Math.min(arrowPad, cw / 2), Math.max(arrowPad, cw - arrowPad)))
      : Math.round(clamp(ay - ry, Math.min(arrowPad, ch / 2), Math.max(arrowPad, ch - arrowPad)));

    return { mode: "anchored", side, x: rx, y: ry, width: cw, arrow };
  }

  return centerLayout("center");
}
