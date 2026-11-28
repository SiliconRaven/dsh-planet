/**
 * 省电 on the client side (decision 67): the user's choice (自动 / 流畅 / 省电, localStorage
 * dsh-planet:power:v1) and whether conversation windows hide the planet, which the engine turns
 * into how often it draws (src/scene/index.js setPower). Pure apart from the storage helpers.
 */
export const POWER_MODES = [["auto", "自动"], ["smooth", "流畅"], ["saver", "省电"]];
const KEY = "dsh-planet:power:v1";

export function readPowerMode() {
  try { const v = localStorage.getItem(KEY); return POWER_MODES.some(([k]) => k === v) ? v : "auto"; } catch { return "auto"; }
}
export function writePowerMode(mode) {
  try { localStorage.setItem(KEY, mode); } catch { /* private mode */ }
}

/**
 * How much of the w × h planet area the open (not minimized) windows hide, 0..1, sampled on a
 * grid; a maximized window hides all of it. wins: [{ min, max, rect: { x, y, w, h } | null }].
 * dock: px taken by a docked conversation on the right (narrow panels).
 */
export function coverage(wins, w, h, dock = 0) {
  if (!(w > 0 && h > 0)) return 0;
  const open = (wins ?? []).filter((x) => x && !x.min);
  if (open.some((x) => x.max)) return 1;
  const rects = open.map((x) => x.rect).filter((r) => r && r.w > 0 && r.h > 0);
  if (dock > 0) rects.push({ x: w - dock, y: 0, w: dock, h });
  if (!rects.length) return 0;
  const NX = 24, NY = 16;
  let hit = 0;
  for (let i = 0; i < NX; i++) {
    const px = ((i + 0.5) / NX) * w;
    for (let j = 0; j < NY; j++) {
      const py = ((j + 0.5) / NY) * h;
      if (rects.some((r) => px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h)) hit++;
    }
  }
  return hit / (NX * NY);
}

/** Hidden enough to stop drawing: nine tenths behind windows. */
export const COVERED_AT = 0.9;
