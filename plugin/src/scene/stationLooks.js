/** Work surfaces share their contact points with the character poses (millimetres, worker faces +Z). */
import { PALETTES } from "../shared/styles.js";
import { MAT } from "./geo.js";
import { ST, panelZ } from "./characters/stationDims.js";

const wood = { mat: MAT.wood, uv: (x, y, z) => [x + z, y] };
const metal = 0x414b53, brass = 0xbd8845, linen = 0xead8ae, ink = 0x394652, leaf = 0x689447;
const across = { rz: Math.PI / 2, seg: 8 }, facing = { rx: Math.PI / 2, seg: 10 };
const D = ST.desk, W = ST.board, B = ST.blueprint;

function supports(P, frame, width, top, front, back, style) {
  const z = (front + back) / 2, h = top - 1.2;
  if (style === "stump") {
    P.cyl(width * .31, width * .39, h, 0, h / 2, z, frame, { seg: 7 });
  } else if (style === "plinth") {
    for (const s of [-1, 1]) {
      P.box(3.5, h, back - front - 1, s * (width / 2 - 3), h / 2, z, frame);
      P.box(5.1, 1.1, back - front + .4, s * (width / 2 - 3), .55, z, frame);
    }
  } else if (style === "trestle") {
    for (const s of [-1, 1]) for (const side of [-1, 1]) {
      const x = s * (width / 2 - 3.2);
      P.beam([x, .5, z + side * (back - front) * .45], [x, h, z + side], 1.7, frame);
    }
    P.box(width - 5, 1.1, 1.5, 0, h * .48, z, frame, wood);
  } else {
    for (const x of [-width / 2 + 1.8, width / 2 - 1.8]) {
      for (const zz of [front + 1.3, back - 1.3]) P.box(1.7, h, 1.7, x, h / 2, zz, frame, wood);
    }
  }
}

function tabletop(P, c, width, top, front, back) {
  supports(P, c.frame, width, top, front, back, c.base);
  P.box(width, 1.2, back - front, 0, top - .6, (front + back) / 2, c.surface, c.timber ? wood : {});
}
function writingPad(P, colour, w = 12) {
  P.box(w, D.keyY - D.topY, 4.7, 0, (D.keyY + D.topY) / 2, D.keyZ, colour);
}
function scroll(P, x, y, z, w, d, paper, handles, thickness = .36) {
  P.box(w, thickness, d, x, y + thickness / 2, z, paper);
  for (const s of [-1, 1]) {
    P.cyl(.82, .82, d + 1.1, x + s * w / 2, y + .75, z, handles, { rx: Math.PI / 2, seg: 6 });
  }
}
function taskLamp(P, x, z, frame, glass) {
  P.cyl(1.8, 2.2, .9, x, D.topY + .45, z, frame);
  P.box(.7, 4.4, .7, x, D.topY + 2.5, z, frame);
  P.cyl(1.1, 2.7, 2.6, x, D.topY + 6, z, glass, { seg: 8 });
}
function keyboard(P, c) {
  writingPad(P, c.frame);
  for (const k of [-1, 0, 1]) P.box(9.8, .25, .46, 0, D.keyY + .13, D.keyZ + k, c.mark);
}
function terminal(P, c, w) {
  const [x, y, z] = D.screen;
  P.box(w, D.screenH + 1.8, 1.35, x, y, z + .78, c.frame);
  P.box(D.screenW, D.screenH, .25, x, y, z + .05, 0x283b49);
}
const desks = {
  cottage(P, c) {
    writingPad(P, linen);
    P.box(16.8, 7.2, 1.2, -1.9, D.topY + 3.6, 19.2, c.frame, wood);
    P.box(17.5, 1.1, 4.2, -1.9, D.topY + 7.4, 18, c.surface, wood);
    for (const [i, col] of [c.accent, linen, c.roof].entries())
      P.box(1.65, 4.6 + i * .55, 2.7, -7.9 + i * 2, D.topY + 2.3 + i * .275, 17.4, col, { rz: i === 2 ? -.17 : 0 });
    taskLamp(P, 8, 16.8, brass, c.roof);
  },
  wafu(P, c) {
    writingPad(P, linen);
    P.box(18, 1.3, 4.1, 0, D.topY + .65, 17.2, c.frame, wood);
    for (const x of [-7, -3.6, 0, 3.6, 7]) {
      P.box(.44, .48, 3.7, x, D.topY + 1.5, 17.2, brass);
      P.cyl(.78, .78, 2.1, x, D.topY + 1.7, 17.55, c.accent, { rx: Math.PI / 2, seg: 5 });
    }
    P.cyl(1.5, 1.8, 2.3, 9.4, D.topY + 1.15, 12, ink, { seg: 6 });
  },
  nordic(P, c) {
    writingPad(P, 0xdcb984);
    P.profile([[-9, 2], [-6, -.5], [4, -1.4], [7, -.2], [9, 2.8], [5, 1.3], [-5, 1.25]], 3, 0, D.topY + 2.2, 16.8, c.frame);
    P.beam([-.5, D.topY + 3.6, 16.8], [-.5, D.topY + 12, 16.8], .55, c.frame);
    P.tri([[-.25, D.topY + 11, 16.8], [6, D.topY + 5.1, 16.8], [-.25, D.topY + 5.1, 16.8]], linen);
    P.box(1.3, 1.1, 5, -9, D.topY + .55, 12.2, c.accent, { ry: -.35 });
  },
  mediterranean(P, c) {
    writingPad(P, linen);
    P.cyl(3.7, 4.2, 1.1, -2, D.topY + .55, 16, brass, { seg: 10 });
    P.box(5.9, .45, .65, -2, D.topY + 1.3, 16, c.roof, { ry: .72 });
    P.cyl(1.25, 2.5, 3.3, 8.1, D.topY + 1.65, 16.9, 0xc37a51);
    P.beam([8.1, D.topY + 2.8, 16.9], [9.4, D.topY + 8.3, 16.9], .55, brass);
    for (const x of [-8, -5.4, -2.8, -.2, 2.4, 5, 7.6]) P.box(1.65, .7, .35, x, D.topY - .6, D.front - .16, c.roof);
  },
  steampunk(P, c) {
    writingPad(P, metal);
    P.box(12, 3.7, 4.9, 0, D.topY + 1.9, 15.9, brass);
    P.cyl(1.4, 1.4, 13.6, 0, D.topY + 4.7, 16.7, metal, across);
    P.box(9.5, 4.5, .45, 0, D.topY + 6.4, 17.15, linen, { rx: .18 });
    for (const x of [-3.9, -1.3, 1.3, 3.9]) P.cyl(.82, 1, .42, x, D.keyY + .21, D.keyZ, brass, { seg: 6 });
  },
  mushroom(P, c) {
    writingPad(P, 0x92b95a);
    P.box(10, .75, 4.2, 0, D.keyY + .06, D.keyZ + .4, 0xa5c46a, { ry: .12 });
    P.cyl(1.05, 1.45, 5.8, 7.6, D.topY + 2.9, 16.4, linen);
    P.cyl(.45, 3.5, 2.8, 7.6, D.topY + 6.4, 16.4, c.roof, { seg: 8 });
    P.beam([-6, D.topY + .6, 16], [-8.7, D.topY + 6.3, 17.3], .75, leaf);
    P.profile([[-1, 0], [0, -.6], [2.2, 2.6], [2.6, 5], [.1, 3.5]], .28, -10.7, D.topY + 4, 17, 0x91b96a);
  },
  chinese(P, c) {
    scroll(P, 0, D.topY, D.keyZ, 12.7, 4.9, linen, brass, D.keyY - D.topY);
    P.box(4.1, 1.1, 3, -8.3, D.topY + .55, 15.8, ink);
    for (const x of [1.5, 8.8]) P.box(.75, 6.6, 1, x, D.topY + 3.3, 18.1, c.frame);
    P.box(9.6, .85, 1.2, 5.15, D.topY + 6.6, 18.1, c.frame);
    for (const x of [2.9, 5.25, 7.5]) {
      P.box(.42, 4.1, .42, x, D.topY + 4.3, 18.1, brass);
      P.cyl(.45, .08, 1.45, x, D.topY + 1.9, 18.1, ink, { seg: 5 });
    }
  },
  outpost(P, c) {
    keyboard(P, c);
    terminal(P, c, 17.6);
    for (const s of [-1, 1]) {
      P.box(2.2, 7.8, 2.8, s * 6.8, D.topY + 3.9, 18.1, c.frame);
      P.box(3.4, 2.4, 2.3, s * 7.5, D.screen[1] + 4.2, 18.4, c.accent);
    }
    P.box(4.2, 2.8, 4.6, 9.2, D.topY + 1.4, 12.5, metal);
  },
  cyberpunk(P, c) {
    keyboard(P, c);
    const [, y, z] = D.screen;
    P.pane(D.screenW + 2.1, D.screenH + 1.55, 0, y, z + .3, Math.PI, 0x64bccc, 4);
    for (const s of [-1, 1]) {
      P.cyl(1.4, 2.4, 2.2, s * 8.1, D.topY + 1.1, 17.7, c.frame, { seg: 6 });
      P.glow(.65, D.screenH + 1, .55, s * 7.6, y, z, s < 0 ? 0x6fe4f6 : c.accent, 4);
    }
    P.glow(16, .5, .55, 0, D.topY - .55, D.front, 0x62dbe6, 4);
  },
  medieval(P, c) {
    scroll(P, 0, D.topY, D.keyZ, 12.2, 5, linen, 0xa87543, D.keyY - D.topY);
    P.cyl(1.7, 2.2, .95, 8, D.topY + .48, 17, brass);
    P.cyl(.83, .94, 4.8, 8, D.topY + 3.25, 17, 0xf1dbad, { seg: 6 });
    P.cyl(.05, .52, 1.8, 8, D.topY + 6.5, 17, 0xe7943c, { seg: 5 });
    P.cyl(1.1, 1.65, 1.7, -7.2, D.topY + .85, 16.7, ink);
    P.beam([-7.2, D.topY + 1.45, 16.7], [-9.8, D.topY + 6.8, 16.8], .45, brass);
    P.profile([[-2.1, 4.8], [-1.9, 1.8], [0, 0], [1.2, 2.4], [.25, 5.8]], .34, -9.4, D.topY + 5.6, 16.8, 0xf4e9cd);
  },
  research(P, c) {
    keyboard(P, c);
    terminal(P, c, 15.1);
    P.box(5, .85, 3, 0, D.topY + .43, 18.6, c.frame);
    P.box(1.2, 6.6, 1.1, 0, D.topY + 3.4, 18.7, c.frame);
    P.box(4.1, 1.4, 4.1, -9.4, D.topY + .7, 15.5, c.accent);
    for (const z of [14.3, 16.5]) {
      P.cyl(.74, .85, 3.3, -9.4, D.topY + 2.65, z, 0x9ddacf, { seg: 6 });
      P.cyl(.85, .85, .55, -9.4, D.topY + 4.5, z, c.roof, { seg: 6 });
    }
  },
};

const bx = (W.x0 + W.x1) / 2, by = (W.y0 + W.y1) / 2, bz = W.faceZ;
const bw = W.x1 - W.x0 + 5.6, bh = W.y1 - W.y0 + 4.8;
const top = by + bh / 2, bottom = by - bh / 2;

function boardFeet(P, c, offset = 11.7) {
  for (const s of [-1, 1]) {
    const x = bx + s * offset;
    P.box(1.8, bottom + 2, 1.8, x, (bottom + 2) / 2, bz + 1.1, c.frame);
    P.box(3.1, 1.2, 7.3, x, .6, bz + .8, c.frame);
  }
}
function rim(P, c) {
  for (const y of [bottom, top]) P.box(bw + 1, 1.05, 1.7, bx, y, bz + .44, c.frame);
  for (const s of [-1, 1]) P.box(1.05, bh, 1.7, bx + s * bw / 2, by, bz + .44, c.frame);
}
function panel(P, col, inset = 0) { P.box(bw, bh, .95, bx, by, bz + .475 + inset, col); }
function gableCrown(P, c, rise) {
  P.profile([[-bw / 2, 0], [bw / 2, 0], [0, rise]], 2.4, bx, top, bz + 1, c.frame);
  for (const s of [-1, 1]) P.beam([bx + s * (bw / 2 + 1), top, bz + .2], [bx, top + rise + .55, bz + .2], 1.4, c.roof);
}
const boards = {
  cottage(P, c) {
    boardFeet(P, c);
    panel(P, 0xc89862, .42);
    rim(P, c);
    gableCrown(P, c, 4.2);
    P.box(17.5, 11.8, .34, bx - 1.8, by, bz + .17, linen);
    P.box(5.4, 4.9, .32, bx + 9.9, by + 2, bz + .16, c.paper, { rz: -.09 });
  },
  wafu(P, c) {
    boardFeet(P, c);
    panel(P, 0xd8b47d, .48);
    for (const s of [-1, 1]) P.box(1.6, bh + 2.8, 2.3, bx + s * (bw / 2 + .2), by + .5, bz + 1, c.frame);
    for (const s of [-1, 1]) P.box(bw + 4, 1.1, 4.1, bx, top + 1.5, bz + 1 + s * 1.6, c.roof, { rx: s * .32 });
    for (const x of [-8.4, 1.1, 9.2]) {
      P.profile([[-3.7, -4.4], [3.7, -4.4], [3.7, 2.6], [0, 4.5], [-3.7, 2.6]], .4, bx + x, by, bz + .2, linen);
      P.box(.45, 2.9, .4, bx + x, by + 5.6, bz - .25, c.accent);
    }
  },
  nordic(P, c) {
    boardFeet(P, c, 10.5);
    P.profile([[-13.8, -7.7], [13.8, -7.7], [13.6, 7.2], [4.9, 10.4], [-7.4, 9.7], [-13.8, 6.8]], 1.65, bx, by, bz + .825, 0x668384);
    for (const s of [-1, 1]) {
      P.box(1.8, bh + 3, 1.9, bx + s * 13.1, by + .1, bz + .5, c.surface);
      P.beam([bx + s * 13.7, top + .2, bz], [bx + s * 4.9, top + 4.3, bz], 1.35, c.frame);
    }
    P.box(19, .52, .4, bx, bottom + 1.1, bz - .24, linen);
  },
  mediterranean(P, c) {
    boardFeet(P, c);
    const arch = [[-14, -7.7], [14, -7.7], [14, 5.2], [12.3, 8.6], [7.7, 11.1], [0, 12.1], [-7.7, 11.1], [-12.3, 8.6], [-14, 5.2]];
    P.profile(arch, 1.8, bx, by, bz + 1.4, c.roof);
    P.profile(arch.map(([x, y]) => [x * .89, y * .90]), .4, bx, by, bz + .2, 0xeee6cc);
    for (const x of [-9, -5, -1, 3, 7, 11]) P.box(1.4, 1.4, .44, bx + x, bottom + .8, bz - .3, c.accent, { rz: Math.PI / 4 });
  },
  steampunk(P, c) {
    boardFeet(P, c, 10.5);
    panel(P, 0x54766c);
    rim(P, c);
    P.cyl(3.5, 3.5, 1.2, bx + 8, top + 1.3, bz + .6, brass, facing);
    P.cyl(2.6, 2.6, .6, bx + 8, top + 1.3, bz - .32, linen, facing);
    P.box(.46, 2, .46, bx + 8.48, top + 1.9, bz - .74, metal, { rz: -.43 });
  },
  mushroom(P, c) {
    P.cyl(2, 3.1, 17, bx, 8.5, bz + 1, 0x74533d, { seg: 7 });
    P.beam([bx, 4, bz + 1], [bx - 10, 17, bz + 1], 1.7, 0x78593d);
    P.profile([[-15, -4], [-11.1, -6.9], [-2, -8.6], [8, -7.1], [14, -4.8], [15.4, 2.8], [12.5, 7.5], [3.5, 11.1], [-6, 9.3], [-13.6, 6.4]], 1.4, bx, by, bz + .7, 0x8eaf68);
    for (const s of [-1, 1]) P.beam([bx + 2, top + 2.7, bz - .15], [bx + s * 11, top - .4, bz - .15], .62, 0xc3d78a);
    P.cyl(2.3, 4.3, 1.9, bx - 8, 1, bz + .7, c.roof, { seg: 7 });
  },
  chinese(P, c) {
    boardFeet(P, c, 11.4);
    panel(P, 0xd5b58a, .51);
    rim(P, c);
    P.box(20.3, bh - .9, .48, bx, by, bz + .24, linen);
    for (const s of [-1, 1]) {
      const x = bx + s * 11.95;
      P.box(.54, bh - .5, .5, x, by, bz - .22, c.frame);
      for (const y of [by - 4, by, by + 4]) P.mark(3.1, .55, x, y, bz - .12, c.frame);
    }
    P.box(bw + 3, 1.45, 2, bx, top + .6, bz + .7, c.frame);
  },
  outpost(P, c) {
    boardFeet(P, c);
    panel(P, 0xa7b6b5);
    rim(P, c);
    P.box(bw, 2.3, 1.5, bx, top + .65, bz + .42, metal);
    for (const x of [-10, -5, 0, 5, 10]) P.box(2, 2.1, .48, bx + x, top + .65, bz - .42, c.accent, { rz: -.35 });
    P.box(3.9, 4.5, 2, bx - bw / 2, bottom + 1.7, bz + .45, metal);
  },
  cyberpunk(P, c) {
    P.box(11, 1.5, 7.3, bx, .75, bz + .9, c.frame);
    P.box(3.4, bottom, 2.6, bx, bottom / 2, bz + 1, c.frame);
    const edge = [[-14, -5.2], [-11.5, -7.7], [10.7, -7.7], [14, -4.5], [14, 6.2], [12.3, 7.8], [-12, 7.8], [-14, 5.9]];
    P.profile(edge, 1.7, bx, by, bz + .85, c.frame);
    P.pane(24.6, bh - 1.8, bx, by, bz - .06, Math.PI, 0x589aa4, 0);
    P.glow(14, .54, .6, bx - 4, top - .6, bz - .12, 0x68deef, 4);
    P.glow(.64, 8, .6, bx + 12.7, by - .5, bz - .12, c.accent, 4);
  },
  medieval(P, c) {
    boardFeet(P, c);
    panel(P, c.surface, .5);
    rim(P, c);
    P.box(19.2, 12.8, .42, bx - 1.05, by + .1, bz + .21, linen, { rz: .024 });
    P.cyl(.74, .74, 19.9, bx - 1.1, by + 6.4, bz - .47, 0xc6a271, { ...across, seg: 6 });
    P.cyl(.9, .9, .42, bx + 6.8, by - 4.7, bz - .56, 0xa14438, { ...facing, seg: 6 });
    for (const s of [-1, 1]) P.cyl(.2, 1.35, 3.1, bx + s * (bw / 2), top + 1.9, bz + .6, c.frame, { seg: 4 });
  },
  research(P, c) {
    boardFeet(P, c, 11.5);
    P.pane(bw, bh, bx, by, bz, Math.PI, 0xa6cfd4, 0);
    P.pane(bw, bh, bx, by, bz + .24, 0, 0xa6cfd4, 0);
    for (const s of [-1, 1]) {
      P.box(1.2, bh * .70, 1.4, bx + s * (bw / 2), by - 1, bz + .2, c.frame);
      P.box(3.4, 1.7, 2.2, bx + s * 11.6, bottom + .6, bz + .1, c.accent);
    }
    P.box(16, .7, 1.8, bx, bottom - .2, bz - .1, c.surface);
    for (const x of [-4, .6, 4.6]) P.box(2.6, .46, .6, bx + x, bottom + .42, bz - .64, c.roof);
  },
};

function blueprint(P, c) {
  tabletop(P, c, 32, B.topY, B.edgeZ, B.farZ);
  const y = B.topY + .14, z = (B.edgeZ + B.farZ) / 2;
  if (c.plan === "scroll") scroll(P, 0, B.topY, z, 23, 9.8, c.paper, c.frame);
  else P.box(26, .28, 10.2, 0, y, z, c.paper);
  const rule = (x0, z0, x1, z1, t = .36) => {
    const lo = Math.hypot(x1 - x0, z1 - z0);
    P.box(lo, .23, t, (x0 + x1) / 2, y + .31, z + (z0 + z1) / 2, c.mark, { ry: -Math.atan2(z1 - z0, x1 - x0) });
  };
  switch (c.diagram) {
    case "hull":
      for (const s of [-1, 1]) {
        rule(-10, 0, -4, s * 2.8);
        rule(-4, s * 2.8, 5, s * 2.6);
        rule(5, s * 2.6, 10, 0);
      }
      for (const x of [-4, 0, 4]) rule(x, -2.35, x, 2.35);
      break;
    case "chart":
      for (const [x, a] of [[-4, .4], [2, -.4], [6, .7]]) rule(x - 2, -3.1, x + 2, 2.3 + a);
      rule(-10, -1.8, -3, 1.2);
      rule(-3, 1.2, 3, -.7);
      rule(3, -.7, 10, 2.9);
      P.cyl(1.55, 1.55, .4, -8, y + .4, z + 1.5, c.accent, { seg: 8 });
      break;
    case "gears":
      for (const [x, r] of [[-5, 2.9], [.25, 1.85], [4.5, 2.4]]) {
        P.cyl(r, r, .27, x, y + .32, z, c.mark, { seg: 7 });
        P.cyl(r * .62, r * .62, .22, x, y + .56, z, c.paper, { seg: 5 });
      }
      rule(-10, -3.8, 9, -3.8);
      break;
    case "veins":
      rule(-10, -2.4, 9, 2.5, .55);
      for (const x of [-6, -1, 4]) {
        rule(x, x * .23, x - 2.2, 3.3);
        rule(x + 1.3, x * .23, x + 3.4, -3.2);
      }
      break;
    case "circuit":
      for (const [x, a] of [[-8, -2], [-2, .3], [4, 2]]) {
        rule(x, -3, x, a);
        rule(x, a, x + 3.8, a);
        P.box(2.1, .3, 1.55, x + 3.5, y + .35, z + a, c.mark);
      }
      break;
    default:
      for (const x of [-8, 0, 8]) rule(x, -3.5, x, 3.3);
      for (const zz of [-3.5, 3.3]) rule(-8, zz, 8, zz);
      rule(-7, .6, -2, .6);
      rule(2, -.8, 7, -.8);
      if (c.diagram === "shoji") {
        for (const x of [-4, 4]) rule(x, -3.5, x, 3.3);
        rule(-8, 1.8, 8, 1.8);
      }
  }
  if (c.plan === "light") P.glow(23, .38, .5, 0, y + .25, z + 4.7, c.accent, 4);
  else P.box(.65, .6, 6.3, 13.1, y + .24, z, c.frame, { ry: .19 });
}

function controlStand(P, c) {
  const m = ST.machine;
  const geared = ["steam", "server", "compressor", "chamber"].includes(c.machine);
  if (geared) {
    P.box(14.9, 10, 3.1, -.45, 9.7, 12.55, c.frame, { rx: .316 });
  } else {
    // Horizontal guide and wooden keys on the front of a loom, mill or press.
    P.box(13.8, 1.6, 2.7, -.4, 11.4, 12.55, c.frame, wood);
    for (const x of [-6, 6]) P.beam([x, 2.5, 14.1], [x, 12.2, 12.7], 1.18, c.frame);
  }
  for (const [i, [x, y]] of m.buttons.entries())
    P.cyl(.88, .91, geared ? .95 : 2.2, x, y, panelZ(y) + (geared ? -.24 : .35), i === 1 ? c.accent : c.mark, { rx: Math.PI / 2 + .316, seg: 6 });
  const [gx, gy, gz] = m.gauge;
  P.box(1.45, 9, 1.55, gx, gy - 4.3, gz + 1.35, c.frame);
  if (geared) {
    P.cyl(2.8, 2.8, .95, gx, gy, gz + .5, c.frame, facing);
    P.cyl(2.25, 2.25, .28, gx, gy, gz - .1, c.paper, facing);
    P.box(.43, 2.1, .35, gx + .34, gy + .43, gz - .36, c.accent, { rz: -.53 });
  } else {
    P.cyl(1.95, 1.95, 1.6, gx, gy, gz + .65, c.accent, facing);
    P.cyl(.66, .66, 2.3, gx, gy, gz + .55, c.frame, facing);
    P.beam([gx + 1.6, gy, gz + .3], [gx + 1.4, gy - 5.6, gz + .9], .36, linen);
  }
  const [lx, ly, lz] = m.lever;
  P.box(2.5, 3, 2.2, lx, ly - .5, lz + .46, c.frame);
}
function wheel(P, c, x, y, z, r) {
  const rot = { rz: Math.PI / 2, seg: 10 };
  for (let i = 0; i < 4; i++) P.box(1.65, r * 1.9, 1.2, x, y, z, c.frame, { rx: i * Math.PI / 4 });
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4, b = a + Math.PI / 4;
    P.beam([x, y + Math.cos(a) * r, z + Math.sin(a) * r], [x, y + Math.cos(b) * r, z + Math.sin(b) * r], 1.1, c.surface);
  }
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4;
    P.box(4.25, 1.35, r * .46, x, y + Math.cos(a) * r, z + Math.sin(a) * r, c.frame, { rx: a });
  }
  P.cyl(r * .2, r * .2, 5.5, x, y, z, c.accent, rot);
}
function machine(P, c) {
  P.box(21.6, 2.5, 16, 1, 1.25, 19.5, c.surface);
  switch (c.machine) {
    case "waterwheel":
      wheel(P, c, -6.8, 11.2, 20, 8.3);
      if (c.look === "nordic") P.box(12.7, 1.6, 4.1, 4.4, 19.7, 23, c.roof, { rx: .16 });
      else P.beam([-1, 7.4, 17.9], [8, 12.8, 17.9], 1, c.accent);
      for (const x of [1.4, 8.9]) P.box(1.8, 16.5, 2.4, x, 10.6, 23.6, c.frame, wood);
      P.box(11.5, 2, 5, 4.4, 19.2, 23.5, c.frame, wood);
      P.cyl(5.4, 2, 6.8, 4.3, 15.2, 22.4, c.surface, { seg: 6 });
      break;
    case "press":
      for (const x of [-6.7, 7.3]) P.box(2.3, 22, 2.5, x, 13.4, 22.7, c.frame, wood);
      P.box(17.1, 2.7, 3.1, .3, 24.4, 22.7, c.frame, wood);
      P.cyl(6.1, 5.5, 7.8, .3, 6.4, 22, c.surface, { seg: 10 });
      P.cyl(4.9, 5.3, 1.9, .3, 12.1, 22, c.frame);
      P.cyl(1.4, 1.4, 13, .3, 19.3, 22, brass);
      for (const y of [16.2, 18.6, 21.0]) P.cyl(1.85, 1.85, .64, .3, y, 22, metal);
      P.box(10, .9, 1.15, .3, 26.3, 22, c.accent, { ry: .32 });
      break;
    case "loom":
      for (const x of [-7.6, 7.6]) P.beam([x, 2.5, 16], [x, 25, 24], 1.65, c.frame);
      for (const y of [6, 22.5]) P.cyl(1.15, 1.15, 17, 0, y, 17 + (y - 6) * .34, c.frame, across);
      P.box(12, 16.6, .68, 0, 14.5, 20.1, c.paper, { rx: .33 });
      for (const x of [-4, -1.6, 1.6, 4]) P.box(.52, 15.3, .36, x, 14.5, 19.55, c.accent, { rx: .33 });
      break;
    case "steam":
      P.cyl(5.6, 6.4, 15.9, 3.6, 10.4, 21.5, brass, { seg: 12 });
      for (const y of [5, 13, 18.5]) P.cyl(6.35, 6.6, .95, 3.6, y, 21.5, c.frame, { seg: 12 });
      P.cyl(2.3, 5.6, 3.6, 3.6, 20.2, 21.5, brass, { seg: 12 });
      wheel(P, c, -6.3, 11.5, 20, 5.9);
      P.cyl(1.5, 1.8, 16.7, 7.5, 27.6, 24, metal);
      P.cyl(2.3, 2.1, 1.65, 7.5, ST.machine.pipeTop[1] - .825, 24, brass);
      break;
    case "spores":
      for (const [x, y, z, r] of [[3.8, 16.9, 22, 7.1], [-6, 10.2, 18.1, 4.6]]) {
        P.cyl(r * .52, r * .79, y - 2, x, y / 2 + 1, z, 0xcbb995);
        P.cyl(r * .36, r, 4.3, x, y + 1.5, z, c.roof, { seg: 9 });
        P.cyl(r * .16, r * .34, 1.25, x, y + 4.1, z, linen, { seg: 7 });
      }
      break;
    case "server":
      for (const [x, h, col] of [[-4.9, 22, c.frame], [4.9, 27, c.roof]]) {
        P.box(8.65, h, 8, x, 2.5 + h / 2, 21.5, col);
        for (let i = 0; i < 4; i++) {
          const y = 6 + i * (h - 8) / 3;
          P.box(7, 2.7, .65, x, y, 17.2, metal);
          P.glow(3.9, .42, .45, x - .45, y, 16.77, i % 2 ? c.accent : 0x63dbe9, 4);
        }
      }
      break;
    case "chamber":
      P.cyl(6.9, 7.4, 3.8, 1.9, 4.4, 21, c.frame, { seg: 12 });
      P.cyl(5.1, 5.1, 12.3, 1.9, 12.2, 21, 0x9fcaca, { seg: 12 });
      for (const x of [-3.1, 6.9]) P.box(1, 13.8, 1.5, x, 12.3, 21, c.frame);
      P.cyl(5.1, 6.7, 3.1, 1.9, 19.5, 21, c.surface, { seg: 12 });
      P.cyl(1.8, 2.8, 4.5, 1.9, 23, 21, c.roof);
      P.glow(3.5, 3.7, .45, 1.9, 11.3, 15.95, 0x8dd9d9, 4);
      break;
    case "compressor":
      for (const x of [-4.9, 5.1]) {
        P.cyl(4.1, 4.1, 12, x, 8, 21.8, metal, { rx: Math.PI / 2, seg: 10 });
        P.cyl(4.3, 4.3, 1.1, x, 8, 18, c.accent, { rx: Math.PI / 2, seg: 10 });
      }
      P.box(10, 6, 8, 1.2, 14.6, 21.6, c.surface);
      for (let i = 0; i < 4; i++) P.box(10.7, .75, 8.7, 1.2, 12.2 + i * 1.65, 21.6, c.frame);
      P.beam([-4.9, 11, 24.5], [-4.9, 20.5, 24.5], 1.45, metal);
      break;
    default: // stone quern under a timber grain hopper
      P.cyl(7.4, 7.1, 3.8, .5, 4.4, 21.5, 0x8e897b, { seg: 12 });
      P.cyl(6.9, 7.25, 3.2, .5, 8, 21.5, 0xb9ad92, { seg: 12 });
      for (const x of [-7, 8]) P.box(1.65, 17, 2, x, 10.7, 23.6, c.frame, wood);
      P.box(17.6, 1.7, 3, .5, 19.4, 23.6, c.frame, wood);
      P.cyl(5.7, 1.6, 6.8, .5, 16, 21.2, c.surface, { seg: c.look === "medieval" ? 4 : 8 });
      P.box(1.35, 3, 1.5, .5, 10.6, 21.2, c.frame);
  }
  controlStand(P, c);
}

function scope(P, c) {
  const T = ST.telescope, head = [0, 13, 17];
  if (c.base === "plinth") {
    P.cyl(4.2, 6.4, 2.1, 0, 1.05, 17, c.frame);
    P.box(3.7, 11.5, 4.1, 0, 7.8, 17, c.surface);
  } else {
    for (const [x, z] of [[0, 26], [6.4, 10.6], [-6.4, 10.6]]) P.beam(head, [x, .4, z], 1.12, c.frame);
  }
  const tilted = { rx: Math.PI / 2 - .52, seg: 8 };
  const back = [0, 15.2, 14.6], pos = t => [0, back[1] + Math.sin(.52) * t, back[2] + Math.cos(.52) * t];
  P.cyl(2.15, 2.5, 3.8, 0, 14.4, 17, c.frame);
  const electronic = ["holo", "field", "lab"].includes(c.scope);
  if (c.scope === "sight") {
    P.beam(back, pos(16.6), 1.5, c.frame);
    for (const [t, r] of [[4.9, 2.3], [14.9, 3.6]]) {
      const [, y, z] = pos(t);
      // Open peep sight, with the optical axis passing through the square aperture.
      for (const s of [-1, 1]) {
        P.box(.7, r * 2, .8, s * r, y, z, c.accent);
        P.box(r * 2, .7, .8, 0, y + s * r, z, c.accent);
      }
    }
  } else if (electronic) {
    const [, y, z] = pos(8.5);
    P.box(5.7, 17, 4.8, 0, y, z, c.surface, tilted);
    for (const t of [2.5, 13.5]) P.cyl(3.3, 3.2, 1.4, ...pos(t), c.frame, tilted);
    P.cyl(2.2, 2.2, .65, ...pos(17.1), 0x78bfc7, tilted);
    P.box(2.2, 6.8, 2.1, 3.5, y + 1.1, z, c.accent, tilted);
    if (c.scope === "holo") P.glow(.58, 1.25, 6.4, -2.87, y + .52, z, 0x6adddd, 4);
    if (c.scope === "lab") P.cyl(1.35, .93, 8.3, -3.05, y + .8, z, c.roof, tilted);
  } else {
    P.cyl(2.9, 1.65, 19, ...pos(9.5), c.scope === "brass" ? brass : c.surface, tilted);
    for (const [t, r] of [[3, 2.2], [11, 2.65], [18.8, 3.16]]) P.cyl(r, r, 1.12, ...pos(t), c.frame, tilted);
    P.cyl(2.38, 2.38, .38, ...pos(19.5), 0x8bb9c2, tilted);
  }
  P.beam(back, [0, 15.2, T.eye[2]], 1.65, c.frame);
  P.cyl(.95, 1.25, T.eye[1] - 15.2, T.eye[0], (T.eye[1] + 15.2) / 2, T.eye[2], metal);
  P.cyl(1.15, 1.15, 1.5, ...T.knob, c.accent, across);
}

function site(P, c, snow) {
  const front = ST.site.faceZ + 1, back = 32.2, peak = c.roofline === "steep" ? 34 : 30;
  P.box(31.2, 1.35, 20, 0, .675, 23, c.surface);
  for (const x of [-14.3, 14.3]) for (const z of [front, back]) {
    P.box(2, 22.6, 2, x, 12.55, z, c.frame, c.timber ? wood : {});
    P.box(3.1, 2.1, 3.1, x, 2.3, z, c.surface);
  }
  for (const x of [-11.5, 11.5]) P.box(1.5, 21.6, 1.5, x, 12.05, ST.site.faceZ + .75, c.surface);
  for (const z of [front, back]) {
    P.box(31, 1.65, 1.75, 0, 24, z, c.frame);
    if (c.roofline === "flat") P.box(9.1, 1.1, 2, 8.9, 25.3, z, c.accent);
    else for (const s of [-1, 1]) P.beam([s * 15, 24, z], [0, peak, z], 1.55, c.frame);
  }
  if (c.roofline !== "flat") P.box(1.7, 1.5, 20, 0, peak, 23, c.frame);
  if (c.roofline === "east") {
    for (const s of [-1, 1]) P.box(2.2, 1.2, 21.6, s * 15.5, 24.6, 23, c.roof, { rz: s * .23 });
  }
  const panel = c.timber ? wood : {};
  for (let row = 0; row < 3; row++) P.box(27.1, 2.15, 1, 0, 3 + row * 2.55, back, c.surface, panel);
  for (const z of [18, 23, 28]) P.box(1.05, 11.7, 4.7, 14.3, 7, z, c.surface, panel);
  P.beam([-14, 3, back], [0, 19, back], 1.15, c.accent);
  P.box(3.7, 1.05, 16.5, -16.4, 10.1, 23, c.surface);
  for (const z of [16.1, 29.9]) P.box(1.1, 13, 1.1, -17.5, 6.5, z, c.frame);
  if (snow) P.box(3.5, .55, 16, -16.4, 10.9, 23, 0xe4edf0);
}

function flowers(P, c) {
  const F = ST.flowers, z = (F.z0 + F.z1) / 2;
  if (c.bed === "pots") {
    for (const x of [-9.5, 0, 9.5]) {
      P.cyl(4.65, 3.6, 2.65, x, 1.325, z, c.surface, { seg: 8 });
      P.cyl(3.96, 3.96, .35, x, 2.76, z, 0x695447, { seg: 8 });
    }
  } else {
    P.box(28.7, F.soilY, 9.25, 0, F.soilY / 2, z, 0x6e5746);
    for (const zz of [F.z0, F.z1]) P.box(30, 2.8, .95, 0, 1.4, zz, c.frame);
    for (const x of [-14.65, 14.65]) P.box(.9, 2.8, 10, x, 1.4, z, c.frame);
    if (c.bed === "hydro") {
      for (const zz of [F.z0 + 1.5, F.z1 - 1.5]) P.box(27, .75, 1.15, 0, 3.1, zz, c.surface);
      P.glow(6.5, .65, .5, 6, 1.8, F.z0 - .56, c.accent, 4);
    }
  }
  const pairs = c.bed === "pots" ? [[-10, -.9], [-8.8, 1.1], [-1, -1], [1.4, 1], [8.5, -.7], [10.5, 1.2]] :
    [[-11, 1], [-8, -2], [-5, 1.6], [-1, -1.6], [3, 1.7], [6, -1.3], [10, 1.7], [12, -1.8]];
  for (const [i, [x, dz]] of pairs.entries()) {
    const zz = z + dz, h = 3.7 + (i * 3 % 5) * .65, y = F.soilY + h;
    P.cyl(.28, .43, h, x, F.soilY + h / 2, zz, c.foliage, { seg: 4 });
    P.profile([[-1.4, .9], [-.4, -.6], [1.55, -.9], [.9, .55]], .46, x + .75, y - 1.7, zz, c.foliage);
    if (c.bloom === "herb") {
      P.cyl(.35, 1.2, 2.6, x, y + .6, zz, c.petals, { seg: 5 });
      P.cyl(.2, .9, 1.6, x, y + 2.1, zz, c.petals, { seg: 5 });
    } else if (c.bloom === "cap") {
      P.cyl(.37, 2.25, 1.7, x, y + .38, zz, c.petals, { seg: 7 });
      P.cyl(.48, .65, .23, x + .7, y + .72, zz, linen, { seg: 5 });
    } else {
      P.cyl(1.75, .9, 1.1, x, y + .3, zz, c.petals, { seg: 5 });
      P.cyl(.59, .69, .5, x, y + .95, zz, 0xe2bc64, { seg: 5 });
    }
  }
}

// Fixed materials describe the object; trim, roof and accent are drawn from the island's chosen palette.
const themes = {
  cottage: {
    base: "legs", surface: 0xbf9469, paper: linen, mark: 0x675343,
    diagram: "rooms", machine: "quern", scope: "brass", roofline: "steep",
    bed: "box", bloom: "flower", petals: 0xedbbba,
  },
  wafu: {
    base: "legs", surface: 0x956248, paper: 0xeadfc5, mark: 0x685b4a,
    diagram: "shoji", machine: "loom", scope: "sight", roofline: "east",
    bed: "box", bloom: "flower", petals: 0xf0becb,
  },
  nordic: {
    frame: 0x654e40, base: "trestle", surface: 0xbb9269, paper: 0xd7c7a5, mark: 0x546777,
    diagram: "hull", machine: "waterwheel", scope: "wood", roofline: "steep",
    bed: "box", bloom: "herb", petals: 0x788aae,
  },
  mediterranean: {
    base: "plinth", surface: 0xdca27e, paper: 0xebd6af, mark: 0x497a94,
    diagram: "chart", machine: "press", scope: "brass", roofline: "low",
    bed: "pots", bloom: "herb", petals: 0x9d89c6,
  },
  steampunk: {
    frame: metal, base: "plinth", surface: 0x966f4c, paper: 0x466779, mark: 0xd5b77c,
    diagram: "gears", machine: "steam", scope: "brass", roofline: "steep",
    bed: "pots", bloom: "flower", petals: 0xeaac69,
  },
  mushroom: {
    frame: 0x725438, base: "stump", surface: 0xb2905c, paper: 0xa2be78, mark: 0x55754d,
    diagram: "veins", machine: "spores", scope: "wood", roofline: "low",
    bed: "box", bloom: "cap", petals: 0xca7467, foliage: 0x789e58,
  },
  chinese: {
    frame: 0x633f32, base: "legs", surface: 0xaf7952, paper: linen, mark: 0x63584c,
    diagram: "rooms", machine: "waterwheel", scope: "sight", roofline: "east",
    bed: "pots", bloom: "flower", petals: 0xe5a9b6,
  },
  outpost: {
    base: "plinth", surface: 0x929b99, paper: 0x747f84, mark: 0xe6cb84,
    diagram: "circuit", machine: "compressor", scope: "field", roofline: "flat",
    bed: "hydro", bloom: "herb", petals: 0xb7ba70,
  },
  cyberpunk: {
    frame: 0x343c4d, base: "plinth", surface: 0x454b64, paper: 0x354b62, mark: 0x72cfda,
    diagram: "circuit", machine: "server", scope: "holo", roofline: "flat",
    bed: "hydro", bloom: "flower", petals: 0xbc87ce, foliage: 0x549c9d,
  },
  medieval: {
    base: "trestle", surface: 0xac825c, paper: 0xd9c39d, mark: 0x9d7253,
    diagram: "chart", machine: "quern", scope: "sight", roofline: "steep",
    bed: "box", bloom: "herb", petals: 0xa4aec4,
  },
  research: {
    frame: 0x687d89, base: "plinth", surface: 0xd3dfdf, paper: 0xc4dadd, mark: 0x4c8596,
    diagram: "veins", machine: "chamber", scope: "lab", roofline: "flat",
    bed: "hydro", bloom: "herb", petals: 0x94afac,
  },
};

export const STATION_LOOKS = Object.fromEntries(Object.entries(themes).map(([look, style]) => {
  const withPalette = (build) => (P, pal = PALETTES[look][0], snow = false) => {
    const frame = style.frame ?? pal.trim;
    build(P, {
      foliage: leaf, ...style, look, frame, roof: pal.roof, accent: pal.accent, timber: ["legs", "trestle", "stump"].includes(style.base),
      plan: look === "chinese" || look === "medieval" ? "scroll" : look === "cyberpunk" ? "light" : "sheet"
    }, snow);
  };
  return [look, {
    desk: withPalette((P, c) => {
      tabletop(P, c, 24, D.topY, D.front, D.back);
      if (c.base === "stump") P.cyl(5.7, 4.3, 1.4, 0, .7, -.9, c.roof, { seg: 8 });
      else P.box(10.9, 1.3, 8.8, 0, .65, -.9, c.accent);
      desks[look](P, c);
    }),
    whiteboard: withPalette(boards[look]),
    blueprint: withPalette(blueprint), machine: withPalette(machine),
    telescope: withPalette(scope), site: withPalette(site), flowers: withPalette(flowers),
  }];
}));
