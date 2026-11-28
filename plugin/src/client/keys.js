// The planet page's keys, the pure part (no React, no DOM): which key does what (keyAction, tested in
// test/keys.test.js) and the list the ? card shows (SHORTCUTS). PlanetPage.jsx decides when a key is
// ours at all (the planet page has focus; not while typing, not inside a conversation window) and runs
// the action.
//
// DSH's own bindings all carry Ctrl / Alt / Meta (Ctrl+K search, Ctrl+B sidebar, Ctrl+/ shortcuts,
// Ctrl+` terminal, …) or live in the composer (/, @, Esc Esc), so every key here is a bare key, except
// Alt+D, and anything pressed with Ctrl or Meta is left to DSH.

import { cameraKeyControl, cameraKeyFromRelease, letterOfKey } from "../shared/cameraKeys.js";
import { MANUAL_BUILD } from "./features.js";
export { cameraKeyControl, cameraKeyFromRelease };

/**
 * What the ? card lists, in its groups: keys is what is drawn on the keycaps.
 * (keyAction below is the authority; test/keys.test.js checks that every action here is reachable.)
 */
export const SHORTCUTS = [
  {
    group: "飞到要紧的人",
    items: [
      { keys: ["Space"], label: "下一个要你处理的人", action: "next-alert" },
      { keys: ["1", "–", "9"], label: "飞到右边第几张通报卡的人", action: "alert" },
      { keys: ["]"], label: "下一个干活的", action: "cycle:working" },
      { keys: ["A"], label: "下一个请示 / 有话问你", action: "cycle:waiting" },
      { keys: ["E"], label: "下一个出事的", action: "cycle:error" },
      { keys: ["D"], label: "下一个交差的", action: "cycle:done" },
      { keys: ["/"], label: "找人（名字、任务、对话内容）", action: "find" },
    ],
  },
  {
    group: "开关",
    items: [
      { keys: ["I"], label: "查看模式：悬停高亮建筑，点击看详情", action: "inspect" },
      ...(MANUAL_BUILD ? [
        { keys: ["B"], label: "建造模式：摆放、移动或删除建筑", action: "build" },
        { keys: ["R"], label: "建造中旋转建筑", action: "rotate" },
        { keys: ["Del"], label: "建造中删除选中的建筑", action: "delete" },
      ] : []),
      { keys: ["Ctrl", "Z"], label: "撤销这座岛上一次的自定义改动", action: "undo" },
      { keys: ["N"], label: "新建：新对话或新项目", action: "new" },
      { keys: ["M"], label: "收起全部交谈窗口，再按放回来", action: "windows" },
      { keys: ["Esc"], label: MANUAL_BUILD ? "取消建造或一层层关掉，最后回到全景" : "一层层关掉，最后回到全景", action: "escape" },
      { keys: ["?"], label: "这张快捷键卡", action: "help" },
      { keys: ["Alt", "D"], label: "调试面板", action: "debug" },
    ],
  },
];

/** Free-camera mouse & held-key controls in island mode (shown on the ? card alongside SHORTCUTS). */
export const CAMERA_SHORTCUTS = [
  {
    group: "看岛视角（鼠标）",
    items: [
      { keys: ["左键拖动"], label: "360° 自由转动与大范围俯仰（近乎平视到俯视）", action: "cam:orbit" },
      { keys: ["右键", "中键"], label: "按住拖动沿星球表面平移（右键原地点击仍弹菜单）", action: "cam:pan-mouse" },
      { keys: ["滚轮"], label: "大范围拉近 / 拉远，拉到整球范围才退回全景", action: "cam:zoom" },
    ],
  },
  {
    group: "看岛视角（键盘）",
    items: [
      { keys: ["W", "A", "S", "D"], label: "沿星球表面平滑平移（看岛时优先于 A / D 跳转）", action: "cam:pan-wasd" },
      { keys: ["↑", "↓", "←", "→"], label: "方向键沿星球表面平滑平移", action: "cam:pan-arrows" },
      { keys: ["Q", "E"], label: "视角左右转动（看岛时优先于 E 跳转）", action: "cam:yaw" },
      { keys: ["R", "F"], label: MANUAL_BUILD ? "抬高 / 压低视角（建造中 R 仍用于旋转建筑）" : "抬高 / 压低视角", action: "cam:pitch" },
    ],
  },
];

const letterOf = letterOfKey;

const LETTERS = { a: "waiting", e: "error", d: "done" };

/**
 * What a keydown asks for, from its key, code and modifiers only:
 *   { action: "debug" | "escape" | "help" | "find" | "next-alert" | "new" | "windows" | "inspect" | "build" | "rotate" | "delete" | "undo" }
 *   { action: "alert", n }       1–9: the nth alert card
 *   { action: "cycle", state }   ] A E D: the top bar's counters (working / waiting / error / done)
 * null for anything else (other Ctrl / Meta combinations are left to DSH).
 */
export function keyAction(e) {
  if (!e || e.isComposing) return null;
  const { key, code } = e;
  if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && code === "KeyD") return { action: "debug" };
  if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && (letterOf(e) === "z" || code === "KeyZ")) return { action: "undo" };
  if (e.ctrlKey || e.metaKey || e.altKey) return null;
  if (key === "Escape") return { action: "escape" };
  if (key === "Delete" || key === "Backspace" || code === "Delete") return { action: "delete" };
  if (key === "?" || (code === "Slash" && e.shiftKey)) return { action: "help" };
  if (key === "/" || code === "Slash") return { action: "find" };
  if (code === "Space" || key === " ") return { action: "next-alert" };
  const digit = /^(?:Digit|Numpad)([1-9])$/.exec(code ?? "");
  if (digit && !e.shiftKey) return { action: "alert", n: Number(digit[1]) };
  if (key === "]" || (code === "BracketRight" && !e.shiftKey)) return { action: "cycle", state: "working" };
  if (e.shiftKey) return null; // Shift+letter: left alone
  const letter = letterOf(e);
  if (letter && LETTERS[letter]) return { action: "cycle", state: LETTERS[letter] };
  if (letter === "i") return { action: "inspect" };
  if (letter === "b") return { action: "build" };
  if (letter === "r") return { action: "rotate" };
  if (letter === "n") return { action: "new" };
  if (letter === "m") return { action: "windows" };
  return null;
}
