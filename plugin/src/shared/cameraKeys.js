// Pure camera keyboard routing shared between the client HUD (keys.js / PlanetPage.jsx)
// and the scene engine (scene/index.js for standalone dev pages).
//
// In island mode (看岛模式):
//   WASD / Arrow keys → pan along the planet surface
//   Q / E             → rotate yaw left / right
//   R / F             → pitch up / down (R yields to building rotation while in build mode or a building is selected)
// In overview mode (全景模式), cameraKeyControl returns null so A/E/D keep jumping to waiting/error/done people.

/** The letter a key stands for: the key itself on the user's layout, else the physical key (an IME's "Process"). */
export function letterOfKey(e) {
  if (!e) return null;
  if (typeof e.key === "string" && /^[a-z]$/i.test(e.key)) return e.key.toLowerCase();
  const m = /^Key([A-Z])$/.exec(e.code ?? "");
  return m ? m[1].toLowerCase() : null;
}

const ARROW_MAP = {
  ArrowUp: "pan-forward",
  ArrowDown: "pan-back",
  ArrowLeft: "pan-left",
  ArrowRight: "pan-right",
};

const LETTER_MAP = {
  w: "pan-forward",
  s: "pan-back",
  a: "pan-left",
  d: "pan-right",
  q: "yaw-left",
  e: "yaw-right",
  r: "pitch-up",
  f: "pitch-down",
};

/**
 * Which continuous camera control a keydown activates in the current mode, or null.
 * Never claims keys when Ctrl / Meta / Alt / Shift are held, during IME composition, or outside island mode.
 */
export function cameraKeyControl(e, { mode = "overview", buildingRotate = false } = {}) {
  if (!e || e.isComposing) return null;
  if (mode !== "island") return null;
  if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return null;
  const arrow = ARROW_MAP[e.key] ?? ARROW_MAP[e.code];
  if (arrow) return arrow;
  const letter = letterOfKey(e);
  if (!letter) return null;
  if (letter === "r" && buildingRotate) return null;
  return LETTER_MAP[letter] ?? null;
}

/**
 * Which continuous camera control a keyup should release (ignores modifiers and mode so a held key never sticks
 * after toggling build mode, pressing Shift, or exiting to overview).
 */
export function cameraKeyFromRelease(e) {
  if (!e) return null;
  const arrow = ARROW_MAP[e.key] ?? ARROW_MAP[e.code];
  if (arrow) return arrow;
  const letter = letterOfKey(e);
  return letter ? (LETTER_MAP[letter] ?? null) : null;
}
