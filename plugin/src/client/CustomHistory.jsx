// 「版本」: every saved version of an island's blueprint (the host keeps the last 50), newest first, each
// one restorable. The user lost an AI's whole city to a preset switch while DSH still ran the old host;
// undo walks back one step at a time, this goes straight to the version with the city.
import React, { useEffect, useState } from "react";
import { islandHistory, restoreVersion } from "./bpEdit.js";
import { HOUSE_STYLES } from "../shared/styles.js";
import { Btn, Icon } from "./ui.jsx";

const msg = (err) => String(err?.message ?? err).slice(0, 160);
const pad = (n) => String(n).padStart(2, "0");
const when = (at) => {
  if (!Number.isFinite(at)) return "";
  const d = new Date(at);
  return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
const author = (by) => (by === "user" ? "你" : typeof by === "string" && by.startsWith("agent:") ? "AI" : "");

/** What a version is, in a few words: its look, how many placed buildings, how many removed lots. */
export function versionSummary(bp) {
  if (!bp) return "默认的样子";
  const parts = [];
  if (bp.style?.houseStyle) parts.push(HOUSE_STYLES[bp.style.houseStyle]?.name ?? bp.style.houseStyle);
  const n = Array.isArray(bp.placements) ? bp.placements.length : 0;
  if (n) parts.push(`${n} 个建筑`);
  const r = Array.isArray(bp.remove) ? bp.remove.length : 0;
  if (r) parts.push(`删了 ${r} 处`);
  return parts.length ? parts.join(" · ") : "风格和规划";
}

export function HistoryTab({ rt, island }) {
  const [data, setData] = useState(null); // { rev, current, history }
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(null);
  const [note, setNote] = useState(null);
  const rev = rt.blueprints?.blueprints?.[island.id]?.rev ?? 0;
  useEffect(() => {
    let live = true;
    islandHistory(island).then((d) => { if (live) { setData(d); setError(null); } }, (err) => { if (live) setError(msg(err)); });
    return () => { live = false; };
  }, [island.id, rev]);
  const back = async (v) => {
    setBusy(v.rev); setNote(null);
    try {
      const r = await restoreVersion(rt, island, v.rev);
      setNote({ ok: true, text: `回到了第 ${v.rev} 版的样子（存成第 ${r.rev ?? "?"} 版，之后的版本都还在）` });
    } catch (err) { setNote({ ok: false, text: msg(err) }); } finally { setBusy(null); }
  };
  const rows = data?.history ?? [];
  return (
    <div className="dpl-mk-tabp">
      <section className="dpl-mk-sec">
        <h3 className="dpl-mk-l">版本<small>最近 50 版</small></h3>
        <p className="dpl-note">每次改动都会存一版。点「回到这一版」恢复，之后的版本也不会丢。</p>
        {error ? <p className="dpl-note bad" role="status">读不到版本：{error}</p> : null}
        {!data && !error ? <p className="dpl-note">正在读…</p> : null}
        {data ? (
          <ol className="dpl-ver" aria-label="这座岛的版本">
            <li className="dpl-ver-row now">
              <span className="dpl-ver-n">第 {data.rev} 版</span>
              <span className="dpl-ver-t">现在 · {versionSummary(data.current)}</span>
            </li>
            {rows.map((v) => (
              <li key={v.rev} className="dpl-ver-row">
                <span className="dpl-ver-n">第 {v.rev} 版</span>
                <span className="dpl-ver-t" title={v.note ?? ""}>
                  {when(v.at)}{author(v.by) ? ` · ${author(v.by)}` : ""}{v.note ? ` · ${v.note}` : ""}
                  <small>{versionSummary(v.blueprint)}</small>
                </span>
                <Btn className="dpl-ver-b" onClick={() => back(v)} disabled={busy !== null} aria-label={`回到第 ${v.rev} 版`}>
                  <Icon name="reset" size={13} />{busy === v.rev ? "恢复中…" : "回到这一版"}
                </Btn>
              </li>
            ))}
            {!rows.length ? <li className="dpl-ver-row"><span className="dpl-ver-t">还没有更早的版本</span></li> : null}
          </ol>
        ) : null}
        {note ? <p className={`dpl-note${note.ok ? "" : " bad"}`} role="status">{note.text}</p> : null}
      </section>
    </div>
  );
}
