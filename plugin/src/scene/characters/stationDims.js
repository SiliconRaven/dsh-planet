/**
 * Where the parts of a work station are, seen from the person working at it (M3a).
 *
 * Frame: the person's own root (feet on the ground at the origin, facing +Z, +X = their left hand).
 * Units: planet millimetres (= character units at scale 1). The stations are static island scenery
 * (src/scene/stations.js builds them from these numbers), so they do not grow or shrink with the
 * person: a pose that reaches for a station divides these by the person's scale (ctx.unit) and asks
 * the layer for ground-referenced hands (ctx.exact), so the M1 chibi and a smaller pack both land
 * their hands on the same desk.
 */
export const ST = {
  /** half-built house: the stud in front of each worker, nails go in at these heights */
  site: { faceZ: 13, nails: [13.5, 17, 20.5, 15.2, 19] },
  /** steam machine: control panel facing the operator, lever on its right (−X), gauge above */
  machine: {
    // the panel face leans back like a lectern: from (y0, z0) at its foot to (y1, z1) at its top edge
    panel: { y0: 5.3, z0: 9.15, y1: 14.8, z1: 12.25 }, buttons: [[4.4, 12.2], [1.6, 12.6], [5.8, 10.2]],
    lever: [-6.2, 10.4, 10.6], leverLen: 8.5, gauge: [2, 19.2, 12.4],
    pipeTop: [7.5, 37, 24],
  },
  /** low computer desk on a floor chair (the person sits on the cushion) */
  desk: { topY: 8.6, front: 8.5, back: 19.5, keyY: 9.3, keyZ: 11.2, screen: [0, 20.2, 17.9], screenW: 13.4, screenH: 8.9 },
  /** blueprint table: hands on the near edge, the plan lies on top */
  blueprint: { topY: 11.2, edgeZ: 10, farZ: 22 },
  /** telescope on a tripod with a diagonal eyepiece pointing up: you look down into it */
  telescope: { eye: [0, 17.4, 12.6], knob: [0, 14.2, 16.4] },
  /** whiteboard: face toward the person; the plan is drawn inside the box x0..x1, y0..y1 */
  board: { faceZ: 14, x0: -12.5, x1: 8.5, y0: 14.5, y1: 25 },
  /** flower bed in front of the person */
  flowers: { z0: 9.5, z1: 19.5, soilY: 2.2 },
};

/** z of the machine's slanted control panel face at height y (operator frame, mm). */
export const panelZ = (y) => {
  const p = ST.machine.panel;
  return p.z0 + ((y - p.y0) * (p.z1 - p.z0)) / (p.y1 - p.y0);
};

/**
 * The plan drawn on the whiteboard, one stroke after another: [x0, y0, x1, y1, colour] in the
 * person frame (on the board face). Three boxes, two arrows, a tick. The layer draws the strokes done
 * so far; the whiteboard pose moves the marker along the current one.
 */
export const BOARD_PLAN = (() => {
  const { x0, x1, y0, y1 } = ST.board;
  const s = [];
  const box = (ax, ay, bx, by, c) => { s.push([ax, ay, bx, ay, c], [bx, ay, bx, by, c], [bx, by, ax, by, c], [ax, by, ax, ay, c]); };
  const w = x1 - x0, h = y1 - y0;
  // title line at the top, three boxes in a row below, arrows between them, a tick on the last
  s.push([x0 + w * 0.08, y1 - h * 0.1, x0 + w * 0.55, y1 - h * 0.1, 0]);
  const bw = w * 0.22, by0 = y0 + h * 0.22, by1 = y0 + h * 0.62;
  const bx = [x0 + w * 0.06, x0 + w * 0.39, x0 + w * 0.72];
  box(bx[0], by0, bx[0] + bw, by1, 0);
  s.push([bx[0] + bw + 0.6, (by0 + by1) / 2, bx[1] - 0.6, (by0 + by1) / 2, 1]);
  box(bx[1], by0, bx[1] + bw, by1, 0);
  s.push([bx[1] + bw + 0.6, (by0 + by1) / 2, bx[2] - 0.6, (by0 + by1) / 2, 1]);
  box(bx[2], by0, bx[2] + bw, by1, 2);
  const cx = bx[2] + bw * 0.5, cy = (by0 + by1) / 2;
  s.push([cx - 1.6, cy, cx - 0.4, cy - 1.4, 2], [cx - 0.4, cy - 1.4, cx + 2.0, cy + 1.8, 2]);
  return s;
})();
/** Seconds per stroke, and the pause (stepping back to look) before the board is wiped. */
export const BOARD = { STROKE: 1.25, PAUSE: 4.5 };
export const BOARD_CYCLE = BOARD_PLAN.length * BOARD.STROKE + BOARD.PAUSE;
