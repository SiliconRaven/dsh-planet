// 升级通报 (docs/M3b-world.md §3.2, §10): when an island's level rises, a short notice under the top
// bar, 「dsh_plugins 升到了 小镇！」; a click flies there. The highest level seen per island is kept in
// localStorage (LEVELS_KEY), so a level gained while the page was closed is announced once on the
// next open. The very first run (nothing stored yet) only records, and stays quiet for a while
// afterwards so projections that load late do not look like level-ups.
import React, { useEffect } from "react";
import { readStored, writeStored } from "./runtime.js";
import { hud, setHud } from "./hudStore.js";
import { LEVELS_KEY, levelUps } from "./islandUi.js";
import { Icon } from "./ui.jsx";

/** How long a notice stays (hovering it starts the time again). */
export const TOAST_MS = 9000;
/** After a first run (nothing stored), how long rises are only recorded. */
const FIRST_RUN_QUIET_MS = 2 * 60000;
const MAX_TOASTS = 3;

/** Compare each new World with the levels seen so far; queue a notice per island that went up. */
export function useLevelUps(rt, world, ready) {
  useEffect(() => {
    if (!ready || !world || world.empty) return;
    const h = hud(rt);
    if (h.levels === undefined) {
      const stored = readStored(LEVELS_KEY, null);
      const ok = stored && typeof stored === "object" && !Array.isArray(stored) && Object.keys(stored).length > 0;
      h.levels = ok ? stored : null;
      h.levelsQuietUntil = ok ? 0 : Date.now() + FIRST_RUN_QUIET_MS;
    }
    // (every planet's islands: a level-up on a plugin's planet is news too; its notice flies there)
    const r = levelUps(h.levels, world.allIslands ?? world.islands, { silent: Date.now() < h.levelsQuietUntil });
    if (r.changed) {
      h.levels = r.next;
      writeStored(LEVELS_KEY, r.next);
    }
    if (!r.ups.length) return;
    const at = Date.now();
    const fresh = r.ups.map((u) => ({ ...u, key: `${u.islandId}:${u.level}`, at }));
    const keep = h.toasts.filter((t) => !fresh.some((f) => f.islandId === t.islandId));
    setHud(rt, { toasts: [...keep, ...fresh].slice(-MAX_TOASTS) });
    rt.log("level-up", { n: fresh.length });
  }, [world, ready]); // eslint-disable-line react-hooks/exhaustive-deps
}

const dismiss = (rt, key) => setHud(rt, { toasts: hud(rt).toasts.filter((t) => t.key !== key) });

export function LevelToasts({ rt }) {
  const list = hud(rt).toasts;
  // take each notice down when its time is up
  useEffect(() => {
    if (!list.length) return undefined;
    const due = Math.min(...list.map((t) => t.at + TOAST_MS));
    const timer = setTimeout(() => {
      const now = Date.now();
      setHud(rt, { toasts: hud(rt).toasts.filter((t) => t.at + TOAST_MS > now) });
    }, Math.max(60, due - Date.now()));
    return () => clearTimeout(timer);
  }, [list]); // eslint-disable-line react-hooks/exhaustive-deps
  const fly = (t) => {
    dismiss(rt, t.key);
    rt.select({ kind: "island", islandId: t.islandId });
    rt.call("focusIsland", t.islandId);
  };
  const hold = (t) => setHud(rt, { toasts: hud(rt).toasts.map((x) => (x.key === t.key ? { ...x, at: Date.now() } : x)) });
  return (
    <div className="dpl-toasts" role="status" aria-live="polite">
      {list.map((t) => (
        <div key={t.key} className="dpl-toast dpl-hud dpl-panel" onPointerEnter={() => hold(t)}>
          <button type="button" className="dpl-toast-b" title={`点一下飞到 ${t.title}`} onClick={() => fly(t)} onFocus={() => hold(t)}>
            <span className="dpl-toast-ic" aria-hidden="true"><Icon name="up" size={15} /></span>
            <span className="dpl-toast-t"><b className="dpl-toast-n">{t.title}</b> 升到了 <b className="dpl-toast-lv">{t.levelName}</b>！</span>
            <span className="dpl-toast-k">Lv.{t.level}</span>
          </button>
          <button type="button" className="dpl-icon-btn small" aria-label="知道了" title="知道了" onClick={() => dismiss(rt, t.key)}>
            <Icon name="close" size={13} />
          </button>
        </div>
      ))}
    </div>
  );
}
