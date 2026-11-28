// 自定义 → 预设: a whole look (style + plan + placed buildings) put on an island in one click. The built-in ones are a
// style with its own plan; the player's own keep style, plan and placements, get a
// name and an icon (one of the built-in pictures), can be renamed, re-iconed, deleted, shared.
import React, { useState } from "react";
import { PRESETS, PRESET_BY_ID, resolveStyle } from "../shared/styles.js";
import { hostHas } from "../shared/hostFeatures.js";
import { presetOf, styleSummary } from "./islandUi.js";
import { GROWTH_BADGES, GROWTH_NAMES, GROWTH_OPTIONS } from "./planNames.js";
import { applyPreset, builtinPresets, deletePreset, emptyBlueprint, exportBundle, growthOf, iconFor, importBundle, islandBp, madeForIsland, presetBlueprint, savePreset, updatePreset } from "./bpEdit.js";
import { IslandArt } from "./IslandArt.jsx";
import { Radios, Roving } from "./mkParts.jsx";
import { Btn, Confirm, EditField, Icon } from "./ui.jsx";

const msg = (err) => String(err?.message ?? err).slice(0, 160);

/** The picture a player's preset shows: its chosen icon, else its own style on a plain island. */
function presetLook(island, p) {
  if (p.icon && PRESET_BY_ID.has(p.icon)) return resolveStyle(island, { preset: p.icon });
  return resolveStyle(island, { ...(p.blueprint?.style ?? {}), preset: null });
}

function PresetCard({ island, look, name, badge, growth, on, title, onPick, children, selected, onSelect }) {
  return (
    <div className={`dpl-pre-w${on ? " on" : ""}`}>
      <button type="button" className="dpl-pre" data-roving aria-pressed={on} title={title} onClick={onPick}>
        <span className="dpl-pre-art">
          <IslandArt style={look} />
          {badge ? <span className="dpl-pre-badge">{badge}</span> : null}
        </span>
        <span className="dpl-pre-n">{name}</span>
        {growth ? <span className={`dpl-pre-g g-${growth}`} title={`成长时：${GROWTH_NAMES[growth]}`}>{GROWTH_BADGES[growth]}</span> : null}
        {on ? <span className="dpl-pre-ck" aria-hidden="true"><Icon name="check" size={11} /></span> : null}
      </button>
      {onSelect ? (
        <label className="dpl-pre-sel" title="选中，用来导出分享">
          <input type="checkbox" checked={selected} onChange={(e) => onSelect(e.target.checked)} aria-label={`选中「${name}」`} />
        </label>
      ) : null}
      {children}
    </div>
  );
}

export function PresetsTab({ rt, island, style }) {
  const mine = rt.blueprints?.presets ?? null; // null: the host cannot keep presets yet
  const growthOk = hostHas(rt.blueprints?.host, "blueprint.growth");
  const [busy, setBusy] = useState(null);
  const [note, setNote] = useState(null); // { ok, text }
  const [editing, setEditing] = useState(null); // preset id being renamed
  const [iconOf, setIconOf] = useState(null); // preset id whose icon is being picked
  const [deleting, setDeleting] = useState(null);
  const [saving, setSaving] = useState(false);
  const [saveGrowth, setSaveGrowth] = useState("style");
  const [picked, setPicked] = useState(() => new Set());
  const current = presetOf(style);
  const bp = islandBp(rt, island.id);
  const run = async (key, fn, ok) => {
    setBusy(key); setNote(null);
    try { const r = await fn(); setNote({ ok: true, text: typeof ok === "function" ? ok(r) : ok }); return { ok: true }; }
    catch (err) { setNote({ ok: false, text: msg(err) }); return { error: msg(err) }; }
    finally { setBusy(null); }
  };
  const builtins = builtinPresets();
  return (
    <div className="dpl-mk-tabp">
      <section className="dpl-mk-sec">
        <h3 className="dpl-mk-l" id="dpl-pre-b">自带的<small>一套风格，规划跟着风格走</small></h3>
        <Roving role="group" aria-labelledby="dpl-pre-b" className="dpl-pre-grid">
          {builtins.map((p) => {
            const look = resolveStyle(island, { preset: p.icon });
            const on = current === p.icon && emptyBlueprint(bp);
            return (
              <PresetCard key={p.id} island={island} look={look} name={p.name} on={on}
                title={`${p.name}：${styleSummary(look)}（规划跟着风格走）`}
                onPick={() => run(p.id, () => applyPreset(rt, p, island), (r) => r?.warnings?.length ? `换上了「${p.name}」（${r.warnings[0]}）` : `换上了「${p.name}」`)} />
            );
          })}
        </Roving>
      </section>
      <section className="dpl-mk-sec">
        <h3 className="dpl-mk-l" id="dpl-pre-m">我的预设<small>风格 + 规划 + 摆放的建筑</small></h3>
        {mine === null ? (
          <p className="dpl-mk-warn"><Icon name="warn" size={13} />存自己的预设要宿主帮忙：重启一次 DSH 之后就能用。</p>
        ) : (
          <>
            {mine.length ? (
              <Roving role="group" aria-labelledby="dpl-pre-m" className="dpl-pre-grid">
                {mine.map((p) => {
                  const placed = Array.isArray(p.blueprint?.placements) ? p.blueprint.placements.length : 0;
                  const growth = growthOf(p.blueprint);
                  return (
                    <PresetCard key={p.id} island={island} look={presetLook(island, p)} name={p.name}
                      badge={placed > 0 ? `${placed} 个建筑` : null} growth={growth} on={false}
                      title={`${p.name}（成长：${GROWTH_NAMES[growth]}）${placed > 0 ? `（含 ${placed} 个摆放建筑）` : ""}${p.by && p.by !== "user" ? "（DSH 对话存的）" : ""}：点一下套用到这座岛`}
                      selected={picked.has(p.id)} onSelect={(on) => setPicked((s) => { const n = new Set(s); if (on) n.add(p.id); else n.delete(p.id); return n; })}
                      onPick={() => run(p.id, () => applyPreset(rt, p, island), (r) => r?.warnings?.length ? `套用了「${p.name}」（${r.warnings[0]}）` : `套用了「${p.name}」`)}>
                      <span className="dpl-pre-acts">
                        <button type="button" className="dpl-link" title="改名" onClick={() => setEditing(p.id)}><Icon name="pencil" size={12} /></button>
                        <button type="button" className="dpl-link" title="换图标" aria-expanded={iconOf === p.id} onClick={() => setIconOf(iconOf === p.id ? null : p.id)}><Icon name="brush" size={12} /></button>
                        <button type="button" className="dpl-link bad" title="删除" onClick={() => setDeleting(p.id)}><Icon name="minus" size={12} /></button>
                      </span>
                    </PresetCard>
                  );
                })}
              </Roving>
            ) : <p className="dpl-note">还没有自己的预设。把这座岛调好以后存一个；AI 改好的岛你点「采用」时也会自动存一份。</p>}
            {editing ? (
              <EditField value={mine.find((p) => p.id === editing)?.name ?? ""} label="预设的新名字" saveText="改名" maxLength={40}
                onSave={(t) => run("rename", () => updatePreset(rt, editing, { name: t }), "改好了")} onDone={() => setEditing(null)} />
            ) : null}
            {iconOf ? (
              <div className="dpl-pre-icons" role="group" aria-label="选一个图标">
                {PRESETS.map((ic) => (
                  <button key={ic.id} type="button" className="dpl-pre-ic" title={ic.name}
                    aria-pressed={mine.find((p) => p.id === iconOf)?.icon === ic.id}
                    onClick={() => { const id = iconOf; setIconOf(null); run("icon", () => updatePreset(rt, id, { icon: ic.id }), "图标换好了"); }}>
                    <IslandArt style={resolveStyle(island, { preset: ic.id })} round />
                  </button>
                ))}
                <button type="button" className="dpl-link" onClick={() => { const id = iconOf; setIconOf(null); run("icon", () => updatePreset(rt, id, { icon: null }), "按它自己的风格画"); }}>按风格画</button>
              </div>
            ) : null}
            {deleting ? (
              <Confirm title={`删掉预设「${mine.find((p) => p.id === deleting)?.name ?? ""}」？`} yes="删除" busyText="正在删…"
                onYes={() => run("delete", () => deletePreset(rt, deleting), "删掉了")} onNo={() => setDeleting(null)}>
                只删这个预设；已经套用过它的岛不受影响。
              </Confirm>
            ) : null}
            <div className="dpl-mk-row">
              {saving ? (
                <div className="dpl-pre-save">
                  <Radios labelId="dpl-pre-growth" label="成长时" small="套用后岛升级怎么长" value={saveGrowth}
                    items={GROWTH_OPTIONS} disabled={!growthOk} onPick={setSaveGrowth} />
                  {!growthOk ? <p className="dpl-mk-warn"><Icon name="warn" size={13} />设置成长规则需要重启一次 DSH 才能使用。</p> : null}
                  <div className="dpl-edit-row">
                    <EditField value={island.title.slice(0, 40)} label="预设的名字" saveText="存起来" maxLength={40} alwaysSave
                      onSave={(t) => run("save", () => {
                        const nextBp = presetBlueprint({ ...island, style }, bp);
                        if (growthOk) {
                          if (saveGrowth === "style") delete nextBp.growth;
                          else nextBp.growth = saveGrowth;
                        } else {
                          delete nextBp.growth;
                        }
                        return savePreset(rt, { name: t, icon: iconFor(style), blueprint: nextBp, madeFor: madeForIsland(island) });
                      }, (r) => r?.warnings?.length ? `存成了「${t.trim()}」（${r.warnings[0]}）` : `存成了「${t.trim()}」`)}
                      onDone={() => setSaving(false)} />
                  </div>
                </div>
              ) : (
                <Btn kind="primary" onClick={() => { setSaveGrowth("style"); setSaving(true); }} title="把这座岛现在的风格、规划和摆放的建筑存成一个预设">
                  <Icon name="plus" size={14} />把这座岛存成预设
                </Btn>
              )}
              <Btn disabled={!picked.size || busy === "export"} title={picked.size ? "选中的预设连同它们用到的模型打成一个文件" : "先在预设右上角勾选要分享的"}
                onClick={() => run("export", () => exportBundle({ presets: [...picked], name: `星球预设-${picked.size}个` }), (r) => `导出了（${Math.round((r.bytes ?? 0) / 1024)} KB）`)}>
                <Icon name="up" size={14} />导出{picked.size ? ` ${picked.size} 个` : ""}
              </Btn>
              <label className="dpl-btn dpl-file" title="导入别人分享的预设和模型（.dshplanet.json）">
                <Icon name="folder" size={14} />导入
                <input type="file" accept=".json,application/json" onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  if (f) run("import", () => importBundle(rt, f), (r) => `导入了 ${r.presets?.length ?? 0} 个预设、${r.assets?.length ?? 0} 个模型`);
                }} />
              </label>
            </div>
          </>
        )}
        {note ? <p className={`dpl-note${note.ok ? "" : " bad"}`} role="status">{note.text}</p> : null}
      </section>
    </div>
  );
}
