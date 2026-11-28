// A no-three.js stand-in for lib/client.three.js, so the React UI can be built and checked without
// the real scene. Implements the engine API of docs/M1-contracts.md §3 on a 2D canvas: a planet
// circle, islands at island.dir (M3b; the 32 Fibonacci slots before the model had dirs), houses as squares, people as coloured dots.
// Loaded by dev/harness.html?stub=1 in place of the chunk.
(function () {
  const STATE_HEX = { working: "#4C9AFF", waiting: "#FF9F1C", error: "#FF5A5F", done: "#3CCB7F", idle: "#9AA5B8" };
  const SLOTS = 32;
  const GOLDEN = Math.PI * (3 - Math.sqrt(5));
  const SLOT_DIRS = Array.from({ length: SLOTS }, (_, i) => {
    const y = 1 - ((i + 0.5) / SLOTS) * 2;
    const r = Math.sqrt(1 - y * y);
    return [Math.cos(i * GOLDEN) * r, y, Math.sin(i * GOLDEN) * r];
  });
  /** where an island sits: its model direction, or (older worlds) its slot */
  const dirOf = (isl) => (Array.isArray(isl.dir) && isl.dir.length === 3 ? isl.dir : SLOT_DIRS[(isl.slot ?? 0) % SLOTS]);
  const SPOT_ANGLE = { dock: Math.PI / 2, workshop: 0, shore: -2.2, plaza: null, roam: 2.6, house: 1.9, door: 1.9, parent: 0.3 };
  const hash = (s) => { let h = 2166136261; s = String(s); for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };
  const ease = (x) => (x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2);
  const lerp = (a, b, k) => a + (b - a) * k;
  const mix = (c1, c2, k) => {
    const p = (c) => [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];
    const a = p(c1), b = p(c2);
    return `rgb(${a.map((x, i) => Math.round(lerp(x, b[i], k))).join(",")})`;
  };

  function createPlanet({ onSelect, onEvent } = {}) {
    const root = document.createElement("div");
    root.className = "dpl-stub";
    root.style.cssText = "position:absolute;inset:0;overflow:hidden;touch-action:none;cursor:grab";
    const canvas = document.createElement("canvas");
    canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;display:block";
    root.appendChild(canvas);
    const g = canvas.getContext("2d");

    let world = null;
    let selection = null;
    let dayMode = "auto";
    let fixedHour = null;
    let container = null;
    let raf = 0;
    let running = false;
    let w = 0, h = 0, dpr = 1;
    let t = 0, last = 0;
    let frames = 0, cpuMs = 0, fps = 0, fpsFrames = 0, fpsAt = 0;
    let attaches = 0, detaches = 0;
    const cam = { yaw: 0.4, pitch: -0.25, zoom: 1 };
    let insets = { top: 0, right: 0, bottom: 0, left: 0 }; // optional setInsets (proposed, not in contract §3)
    let anim = null; // { from, to, start, ms }
    let hits = [];
    let ro = null;
    const emit = (type, extra) => { try { onEvent?.({ type, ...extra }); } catch { /* ignore */ } };

    function dayFactor() {
      if (dayMode === "day") return 1;
      if (dayMode === "night") return 0;
      const hr = fixedHour ?? (new Date().getHours() + new Date().getMinutes() / 60);
      if (hr >= 8 && hr < 17) return 1;
      if (hr >= 6 && hr < 8) return (hr - 6) / 2;
      if (hr >= 17 && hr < 19) return 1 - (hr - 17) / 2;
      return 0;
    }
    function rotate([x, y, z]) {
      const cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw);
      const x1 = x * cy + z * sy, z1 = -x * sy + z * cy;
      const cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
      return [x1, y * cp - z1 * sp, y * sp + z1 * cp];
    }
    const radius = () => Math.min(w, h) * 0.4 * cam.zoom;
    /** Zoomed in, the focus point moves to the middle of the part of the panel the UI leaves free. */
    function center() {
      const k = Math.max(0, Math.min(1, (cam.zoom - 1) / 1.4));
      return [w / 2 + (k * (insets.left - insets.right)) / 2, h / 2 + (k * (insets.top - insets.bottom)) / 2];
    }
    function project(v) {
      const [x, y, z] = rotate(v);
      const R = radius();
      const [cx, cy] = center();
      return { x: cx + x * R, y: cy - y * R, z, R };
    }
    function anglesFor(islandId) {
      const isl = world?.islands.find((i) => i.id === islandId);
      if (!isl) return null;
      const [x, y, z] = dirOf(isl);
      const yaw = -Math.atan2(x, z);
      const pitch = Math.atan2(y, Math.hypot(x, z));
      // shortest way round
      let dy = yaw - cam.yaw;
      dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      return { yaw: cam.yaw + dy, pitch };
    }
    function animateTo(target, ms) {
      anim = { from: { ...cam }, to: { ...cam, ...target }, start: performance.now(), ms: Math.max(1, ms) };
      wake();
    }

    // ---------- layout ----------
    function islandRadius(isl) {
      const base = isl.kind === "raft" ? 0.06 : 0.055 + 0.014 * Math.sqrt(isl.residents || 1);
      return Math.min(0.13, base);
    }
    function personOffset(p, isl, i) {
      const r = islandRadius(isl);
      const a0 = SPOT_ANGLE[p.spot];
      const jitter = ((hash(p.id) % 1000) / 1000 - 0.5) * 1.1;
      if (a0 == null) return [Math.cos(jitter * 5) * r * 0.2, Math.sin(jitter * 5) * r * 0.2];
      const a = a0 + jitter + i * 0.08;
      const d = r * (p.spot === "dock" || p.spot === "shore" ? 0.92 : 0.62);
      return [Math.cos(a) * d, Math.sin(a) * d];
    }
    /** Offset a unit direction by (dx, dy) in the tangent plane (approximate, fine for a stub). */
    function tangentPoint(dir, dx, dy) {
      const [x, y, z] = dir;
      let ux = -z, uz = x; const ul = Math.hypot(ux, uz) || 1; ux /= ul; uz /= ul; // east
      const vx = -y * uz, vy = z * ux - x * uz, vz = y * ux; // north = dir × east
      const p = [x + ux * dx + vx * dy, y + vy * dy, z + uz * dx + vz * dy];
      const l = Math.hypot(...p);
      return p.map((c) => c / l);
    }

    // ---------- drawing ----------
    function draw() {
      const t0 = performance.now();
      const day = dayFactor();
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      const bg = g.createRadialGradient(w / 2, h * 0.45, 0, w / 2, h * 0.45, Math.max(w, h) * 0.75);
      bg.addColorStop(0, mix("#11163a", "#1A1F4A", day));
      bg.addColorStop(1, mix("#05081c", "#0B1030", day));
      g.fillStyle = bg;
      g.fillRect(0, 0, w, h);
      // stars
      g.fillStyle = `rgba(255,255,255,${0.35 + (1 - day) * 0.45})`;
      for (let i = 0; i < 90; i++) {
        const sx = (hash("sx" + i) % 10000) / 10000 * w, sy = (hash("sy" + i) % 10000) / 10000 * h;
        g.fillRect(sx, sy, i % 7 === 0 ? 2 : 1, i % 7 === 0 ? 2 : 1);
      }
      const R = radius();
      const [cx, cy] = center();
      const sea = g.createRadialGradient(cx - R * 0.35, cy - R * 0.4, R * 0.1, cx, cy, R);
      sea.addColorStop(0, mix("#2f5f86", "#7FD3E0", day));
      sea.addColorStop(0.55, mix("#21456e", "#4FB6D6", day));
      sea.addColorStop(1, mix("#142b4d", "#2A6FA0", day));
      g.fillStyle = sea;
      g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.fill();
      g.strokeStyle = "rgba(160,220,255,.25)"; g.lineWidth = 2; g.stroke();
      hits = [];
      if (!world) { cpuMs = performance.now() - t0; return; }

      const islands = world.islands.map((isl) => ({ isl, dir: dirOf(isl), ...project(dirOf(isl)) }))
        .sort((a, b) => a.z - b.z);
      const peopleBy = new Map();
      for (const p of world.people) (peopleBy.get(p.islandId) ?? peopleBy.set(p.islandId, []).get(p.islandId)).push(p);
      const labels = [];
      for (const it of islands) {
        if (it.z < -0.05) continue;
        const { isl, dir } = it;
        const k = Math.max(0.25, it.z);
        const r = islandRadius(isl) * R;
        const fade = Math.min(1, (it.z + 0.05) * 4);
        g.globalAlpha = fade;
        // island body
        g.save();
        g.translate(it.x, it.y);
        g.scale(1, k);
        if (isl.kind === "raft") {
          g.fillStyle = mix("#5d4326", "#A97B45", day);
          g.fillRect(-r * 0.8, -r * 0.5, r * 1.6, r);
          g.strokeStyle = mix("#3e2c18", "#7a5530", day); g.lineWidth = 1.5;
          for (let i = -2; i <= 2; i++) { g.beginPath(); g.moveTo(-r * 0.8, i * r * 0.2); g.lineTo(r * 0.8, i * r * 0.2); g.stroke(); }
        } else {
          g.fillStyle = isl.wsl ? mix("#7d93a6", "#BFD9EA", day) : mix("#8a7a52", "#F2DFA7", day);
          g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.fill();
          g.fillStyle = isl.wsl ? mix("#9aaab8", "#EEF5FA", day) : mix("#3f6a35", "#8BCB6A", day);
          g.beginPath(); g.arc(0, -r * 0.06, r * 0.82, 0, Math.PI * 2); g.fill();
        }
        g.restore();
        hits.push({ kind: "island", islandId: isl.id, x: it.x, y: it.y, r: r * 1.05, z: it.z });
        if (selection?.islandId === isl.id && selection.kind === "island") {
          g.strokeStyle = "#ffffff"; g.lineWidth = 2; g.setLineDash([5, 4]);
          g.beginPath(); g.ellipse(it.x, it.y, r + 6, (r + 6) * k, 0, 0, Math.PI * 2); g.stroke(); g.setLineDash([]);
        }
        // houses
        for (let hIdx = 0; hIdx < isl.houses; hIdx++) {
          const a = (hIdx / Math.max(1, isl.houses)) * Math.PI * 2 + (isl.seed % 100) / 50;
          const hx = it.x + Math.cos(a) * r * 0.45, hy = it.y + Math.sin(a) * r * 0.45 * k;
          const s = Math.max(5, r * 0.22);
          g.fillStyle = mix("#6b5a4a", "#f4efe6", day);
          g.fillRect(hx - s / 2, hy - s / 2, s, s);
          g.fillStyle = ["#E07A5F", "#3D8BD9", "#C9A227", "#8E6CC6"][(isl.seed + hIdx) % 4];
          g.beginPath(); g.moveTo(hx - s * 0.65, hy - s / 2); g.lineTo(hx, hy - s * 1.05); g.lineTo(hx + s * 0.65, hy - s / 2); g.fill();
          if (isl.active7d && day < 0.5) { g.fillStyle = "#FFD27A"; g.fillRect(hx - s * 0.15, hy - s * 0.15, s * 0.3, s * 0.3); }
          if (isl.smokeHouses?.includes(hIdx)) { g.fillStyle = "rgba(40,40,40,.7)"; g.beginPath(); g.arc(hx + s * 0.3, hy - s * 1.4, s * 0.35, 0, 7); g.fill(); }
          hits.push({ kind: "house", islandId: isl.id, house: hIdx, x: hx, y: hy - s * 0.2, r: s * 0.75, z: it.z + 0.001 });
          if (selection?.kind === "house" && selection.islandId === isl.id && selection.house === hIdx) {
            g.strokeStyle = "#ffffff"; g.lineWidth = 2; g.strokeRect(hx - s * 0.8, hy - s * 1.2, s * 1.6, s * 1.8);
          }
        }
        if (isl.flag) { g.fillStyle = STATE_HEX.done; g.fillRect(it.x - 1, it.y - r * 0.5, 2, r * 0.35); g.fillRect(it.x + 1, it.y - r * 0.5, r * 0.18, r * 0.12); }
        // people
        const list = peopleBy.get(isl.id) ?? [];
        list.forEach((p, i) => {
          const [dx, dy] = personOffset(p, isl, i);
          const pp = project(tangentPoint(dir, dx, dy));
          const pr = (p.sub ? 3.2 : 4.6) * Math.min(1.8, Math.sqrt(cam.zoom));
          const bob = p.state === "working" || p.state === "waiting" ? Math.sin(t * 6 + (hash(p.id) % 10)) * 1.2 : 0;
          g.fillStyle = STATE_HEX[p.state] ?? STATE_HEX.idle;
          g.strokeStyle = "rgba(11,16,48,.8)"; g.lineWidth = 1.2;
          g.beginPath(); g.arc(pp.x, pp.y + bob, pr, 0, Math.PI * 2); g.fill(); g.stroke();
          if (p.badge === "waiting" || p.badge === "error" || p.badge === "done") {
            g.fillStyle = STATE_HEX[p.state];
            g.beginPath(); g.arc(pp.x, pp.y - pr - 8 + bob, 6, 0, 7); g.fill();
            g.fillStyle = "#0B1030"; g.font = "bold 9px system-ui"; g.textAlign = "center"; g.textBaseline = "middle";
            g.fillText(p.badge === "waiting" ? "!" : p.badge === "error" ? "✕" : "✓", pp.x, pp.y - pr - 8 + bob);
          }
          if (selection?.kind === "person" && selection.id === p.id) {
            g.strokeStyle = "#ffffff"; g.lineWidth = 2;
            g.beginPath(); g.arc(pp.x, pp.y + bob, pr + 4, 0, Math.PI * 2); g.stroke();
          }
          hits.push({ kind: "person", id: p.id, x: pp.x, y: pp.y, r: Math.max(9, pr + 4), z: it.z + 0.002 });
          if (cam.zoom > 1.5 && it.z > 0.6) labels.push({ x: pp.x, y: pp.y + pr + 10, text: p.title, small: true });
        });
        g.globalAlpha = 1;
        if (it.z > 0.2) labels.push({ x: it.x, y: it.y + r * k + 14, text: isl.title + (isl.busy ? `  ${isl.busy} 在忙` : ""), wsl: isl.wsl });
      }
      // labels
      g.textAlign = "center"; g.textBaseline = "middle";
      for (const l of labels) {
        g.font = l.small ? "11px system-ui, sans-serif" : "600 12px system-ui, sans-serif";
        const tw = g.measureText(l.text).width + 12;
        g.fillStyle = "rgba(11,16,48,.62)";
        g.beginPath(); g.roundRect(l.x - tw / 2, l.y - 9, tw, 18, 9); g.fill();
        g.fillStyle = "#EEF2FF"; g.fillText(l.text, l.x, l.y + 0.5);
      }
      // back-side arrows for waiting / error people
      const back = new Map();
      for (const p of world.people) {
        if (p.state !== "waiting" && p.state !== "error") continue;
        const it = islands.find((x) => x.isl.id === p.islandId);
        if (!it || it.z > -0.05) continue;
        if (!back.has(p.islandId) || p.state === "waiting") back.set(p.islandId, { it, state: p.state });
      }
      for (const [islandId, { it, state }] of back) {
        const dx = it.x - cx, dy = it.y - cy;
        const l = Math.hypot(dx, dy) || 1;
        const ax = cx + (dx / l) * (R + 18), ay = cy + (dy / l) * (R + 18);
        const ang = Math.atan2(dy, dx);
        g.save(); g.translate(ax, ay); g.rotate(ang);
        g.fillStyle = STATE_HEX[state];
        g.beginPath(); g.moveTo(10, 0); g.lineTo(-6, -8); g.lineTo(-6, 8); g.closePath(); g.fill();
        g.restore();
        g.fillStyle = STATE_HEX[state]; g.beginPath(); g.arc(ax - (dx / l) * 16, ay - (dy / l) * 16, 7, 0, 7); g.fill();
        g.fillStyle = "#0B1030"; g.font = "bold 10px system-ui"; g.fillText(state === "waiting" ? "!" : "✕", ax - (dx / l) * 16, ay - (dy / l) * 16);
        hits.push({ kind: "arrow", islandId, x: ax, y: ay, r: 16, z: 10 });
      }
      cpuMs = performance.now() - t0;
    }

    // ---------- loop ----------
    function frame(now) {
      raf = 0;
      if (!running) return;
      const dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
      last = now;
      t += dt;
      if (anim) {
        const k = Math.min(1, (now - anim.start) / anim.ms);
        const e = ease(k);
        cam.yaw = lerp(anim.from.yaw, anim.to.yaw, e);
        cam.pitch = lerp(anim.from.pitch, anim.to.pitch, e);
        cam.zoom = lerp(anim.from.zoom, anim.to.zoom, e);
        if (k >= 1) { anim = null; emit("camera", { zoomed: cam.zoom > 1.05 }); }
      }
      draw();
      frames++; fpsFrames++;
      if (now - fpsAt > 1000) { fps = Math.round((fpsFrames * 1000) / (now - fpsAt)); fpsFrames = 0; fpsAt = now; }
      raf = requestAnimationFrame(frame);
    }
    function wake() { if (running && !raf) raf = requestAnimationFrame(frame); }
    function resize() {
      if (!container) return;
      const r = container.getBoundingClientRect();
      dpr = Math.min(2, window.devicePixelRatio || 1);
      w = Math.max(1, r.width); h = Math.max(1, r.height);
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
      draw();
    }

    // ---------- input ----------
    let drag = null;
    function hitAt(x, y) {
      let best = null;
      for (const hh of hits) {
        const d = Math.hypot(hh.x - x, hh.y - y);
        if (d > hh.r) continue;
        const rank = hh.kind === "arrow" ? 0 : hh.kind === "person" ? 1 : hh.kind === "house" ? 2 : 3;
        if (!best || rank < best.rank || (rank === best.rank && (hh.z > best.hh.z || d < best.d))) best = { hh, rank, d };
      }
      return best?.hh ?? null;
    }
    const local = (e) => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    canvas.addEventListener("pointerdown", (e) => {
      const [x, y] = local(e);
      drag = { x, y, yaw: cam.yaw, pitch: cam.pitch, moved: false };
      canvas.setPointerCapture?.(e.pointerId);
    });
    canvas.addEventListener("pointermove", (e) => {
      if (!drag) return;
      const [x, y] = local(e);
      if (Math.hypot(x - drag.x, y - drag.y) > 4) drag.moved = true;
      if (!drag.moved) return;
      root.style.cursor = "grabbing";
      const R = radius();
      anim = null;
      cam.yaw = drag.yaw + (x - drag.x) / R;
      cam.pitch = Math.max(-1.4, Math.min(1.4, drag.pitch + (y - drag.y) / R));
    });
    canvas.addEventListener("pointerup", (e) => {
      const d = drag; drag = null; root.style.cursor = "grab";
      if (!d || d.moved) return;
      const [x, y] = local(e);
      const hh = hitAt(x, y);
      if (!hh) { onSelect?.(null); return; }
      if (hh.kind === "arrow") { engine.turnTo(hh.islandId); return; }
      if (hh.kind === "person") onSelect?.({ kind: "person", id: hh.id });
      else if (hh.kind === "house") onSelect?.({ kind: "house", islandId: hh.islandId, house: hh.house });
      else { onSelect?.({ kind: "island", islandId: hh.islandId }); engine.focusIsland(hh.islandId); }
    });
    canvas.addEventListener("dblclick", (e) => { const [x, y] = local(e); if (!hitAt(x, y)) engine.overview(); });
    canvas.addEventListener("wheel", (e) => {
      e.preventDefault();
      anim = null;
      cam.zoom = Math.max(0.7, Math.min(3, cam.zoom * Math.exp(-e.deltaY * 0.0015)));
    }, { passive: false });
    const onKey = (e) => { if (e.key === "Escape" && !e.defaultPrevented) engine.overview(); };

    const engine = {
      attach(el) {
        container = el;
        el.appendChild(root);
        attaches++;
        running = true;
        last = 0;
        window.addEventListener("keydown", onKey);
        if (typeof ResizeObserver === "function") { ro = new ResizeObserver(resize); ro.observe(el); }
        resize();
        wake();
      },
      detach() {
        running = false;
        if (raf) cancelAnimationFrame(raf);
        raf = 0;
        ro?.disconnect(); ro = null;
        window.removeEventListener("keydown", onKey);
        root.remove();
        container = null;
        detaches++;
      },
      setWorld(next) { world = next; },
      setSelection(sel) { selection = sel ?? null; },
      setInsets(ins) { insets = { top: 0, right: 0, bottom: 0, left: 0, ...ins }; },
      setDayMode(m) { dayMode = m === "day" || m === "night" ? m : "auto"; },
      setHour(hr) { fixedHour = hr == null ? null : Number(hr); },
      turnTo(islandId, { ms = 800 } = {}) {
        const a = anglesFor(islandId);
        if (a) animateTo({ ...a, zoom: 1 }, ms);
      },
      focusIsland(islandId) {
        const a = anglesFor(islandId);
        if (a) animateTo({ ...a, zoom: 2.4 }, 700);
      },
      focusPerson(personId) {
        const p = world?.people.find((x) => x.id === personId);
        if (p) engine.focusIsland(p.islandId);
      },
      overview() { animateTo({ zoom: 1, pitch: Math.max(-0.6, Math.min(0.6, cam.pitch)) }, 600); },
      isZoomed: () => cam.zoom > 1.05,
      fastForward(seconds) { t += Number(seconds) || 0; },
      checkInvariants() {
        const bad = [];
        if (world) {
          const ids = new Set(world.islands.map((i) => i.id));
          const dirs = new Set(world.islands.map((i) => dirOf(i).map((v) => v.toFixed(4)).join(",")));
          if (dirs.size !== world.islands.length) bad.push("岛的位置重复");
          for (const p of world.people) if (!ids.has(p.islandId)) bad.push(`${p.id} 不在任何岛上`);
          if (world.people.length > 64) bad.push(`在外面的人 ${world.people.length} > 64`);
        }
        return { ok: bad.length === 0, bad };
      },
      bench(n = 120) {
        const t0 = performance.now();
        for (let i = 0; i < n; i++) draw();
        return { avgMs: +((performance.now() - t0) / n).toFixed(3), calls: 0, triangles: 0, n, stub: true };
      },
      stats: () => ({
        stub: true, fps, cpuMs: +cpuMs.toFixed(2), calls: 0, triangles: 0, people: world?.people.length ?? 0,
        islands: world?.islands.length ?? 0, running, attached: Boolean(container), frames, attaches, detaches,
        size: [Math.round(w), Math.round(h)], zoom: +cam.zoom.toFixed(2),
        quality: { level: 0, name: "stub", auto: false }, build: { pending: 0 },
      }),
      // M3b-2 engine API the stub has nothing to do for: adaptive quality, time-sliced builds, dev level-ups
      setQuality() {},
      flushBuilds() {},
      devLevelUp() { return false; },
      dispose() { engine.detach(); world = null; },
    };
    emit("created");
    return engine;
  }

  window.__ModuleLoader__.load({ id: "dsh-planet", chunk: "client.three.js", factory: () => ({ BUILD_ID: "stub", createPlanet }) });
})();
