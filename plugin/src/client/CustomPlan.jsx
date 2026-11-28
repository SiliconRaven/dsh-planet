// 自定义 → 规划 (docs/blueprint-api.md, the planner's knobs): how the town is laid out, turned, how
// full, the plaza, the coast, which of the style's buildings and leisure places, the landmark.
// Everything left on 跟随风格 follows the island's style when the style changes; anything set here
// stays. Each change shows on the planet at once and is saved a moment later as a new version.
import React from "react";
import { FILLER_IDS, LEISURE_IDS } from "../scene/registryIds.js";
import { hostHas } from "../shared/hostFeatures.js";
import {
  ANCHOR_AT_NAMES, EXTRA_PLAN_NAMES, INFRA_NAMES, SKYLINE_CURVE_NAMES,
  VIGNETTE_NAMES, WORK_NAMES, ZONE_NAMES,
} from "../shared/recipe.js";
import { COAST_NAMES, COAST_OF_STYLE, FILLER_NAMES, GROWTH_NAMES, GROWTH_OPTIONS, LEISURE_NAMES, NO_AXIS, PLAN_NAMES, PLAN_OF_STYLE, PLAZA_NAMES, SHAPE_NAMES } from "./planNames.js";
import { PLAN_FIELDS, editBlueprint, growthOf, islandBp, resetPlan } from "./bpEdit.js";
import { Radios, RangeRow, Toggles } from "./mkParts.jsx";
import { Btn, Icon } from "./ui.jsx";

const FOLLOW = "follow";
const MAX_OPTIONS = [FOLLOW, 0, 2, 4, 6, 10];
const isRecord = (v) => !!v && typeof v === "object" && !Array.isArray(v);

/** Summarize active v2 recipe rules in a blueprint for the 规划 tab, each with a clear mutator. */
export function recipeRuleItems(bp, assets = []) {
  if (!isRecord(bp)) return [];
  const assetName = new Map((Array.isArray(assets) ? assets : []).map((a) => [a.id, a.name]));
  const modelLabel = (id) => assetName.get(id) ?? FILLER_NAMES[id] ?? LEISURE_NAMES[id] ?? INFRA_NAMES[id] ?? WORK_NAMES[id] ?? id;
  const items = [];
  const plan = isRecord(bp.plan) ? bp.plan : {};

  if (isRecord(plan.zones) && Object.keys(plan.zones).length) {
    const parts = Object.entries(plan.zones).map(([z, cfg]) => {
      const bits = [];
      if (Number.isFinite(cfg?.share)) bits.push(`${Math.round(cfg.share * 100)}%`);
      if (Array.isArray(cfg?.floors) && cfg.floors.length === 2) bits.push(`${cfg.floors[0]}–${cfg.floors[1]}层`);
      if (Array.isArray(cfg?.pool) && cfg.pool.length) bits.push(`${cfg.pool.length}模型`);
      return `${ZONE_NAMES[z] ?? z}${bits.length ? `(${bits.join("·")})` : ""}`;
    });
    items.push({
      id: "zones",
      label: "分区份额与模型池",
      summary: parts.join("、"),
      note: "清除分区规则",
      clear: (b) => { if (isRecord(b.plan)) delete b.plan.zones; return b; },
    });
  }

  if (isRecord(plan.skyline) && Object.keys(plan.skyline).length) {
    const bits = [];
    if (plan.skyline.curve) bits.push(SKYLINE_CURVE_NAMES[plan.skyline.curve] ?? plan.skyline.curve);
    if (Number.isInteger(plan.skyline.max)) bits.push(`最高 ${plan.skyline.max} 层`);
    items.push({
      id: "skyline",
      label: "天际线",
      summary: bits.join(" · "),
      note: "清除天际线规则",
      clear: (b) => { if (isRecord(b.plan)) delete b.plan.skyline; return b; },
    });
  }

  if (Number.isFinite(plan.green)) {
    items.push({
      id: "green",
      label: "绿地留白",
      summary: `留白比例 ${Math.round(plan.green * 100)}%`,
      note: "清除绿地留白规则",
      clear: (b) => { if (isRecord(b.plan)) delete b.plan.green; return b; },
    });
  }

  if (Array.isArray(bp.anchors) && bp.anchors.length) {
    const preview = bp.anchors.slice(0, 3).map((a) => {
      const cnt = a.count > 1 ? `×${a.count}` : "";
      const lv = a.minLevel ? ` Lv.${a.minLevel}+` : "";
      return `${ANCHOR_AT_NAMES[a.at] ?? a.at}：${modelLabel(a.model)}${cnt}${lv}`;
    }).join("；");
    const more = bp.anchors.length > 3 ? ` 等共 ${bp.anchors.length} 项` : `（共 ${bp.anchors.length} 项）`;
    items.push({
      id: "anchors",
      label: "语义锚点",
      summary: `${preview}${more}`,
      note: "清除语义锚点",
      clear: (b) => { delete b.anchors; return b; },
    });
  }

  if (Array.isArray(bp.vignettes) && bp.vignettes.length) {
    const names = bp.vignettes.slice(0, 3).map((v) => `${VIGNETTE_NAMES[v.id] ?? v.id}（${ZONE_NAMES[v.zone] ?? v.zone}）`).join("、");
    const more = bp.vignettes.length > 3 ? ` 等共 ${bp.vignettes.length} 组` : `（共 ${bp.vignettes.length} 组）`;
    items.push({
      id: "vignettes",
      label: "微簇场景",
      summary: `${names}${more}`,
      note: "清除微簇场景",
      clear: (b) => { delete b.vignettes; return b; },
    });
  }

  if (isRecord(bp.stages) && Object.keys(bp.stages).length) {
    const keys = Object.keys(bp.stages).sort();
    let unlockCount = 0;
    for (const k of keys) unlockCount += Array.isArray(bp.stages[k]?.unlock) ? bp.stages[k].unlock.length : 0;
    const lvlText = keys.map((k) => `Lv.${k}`).join(" / ");
    items.push({
      id: "stages",
      label: "各级解锁与阶段",
      summary: `${lvlText}${unlockCount ? `（共 ${unlockCount} 项解锁）` : ""}`,
      note: "清除等级阶段规则",
      clear: (b) => { delete b.stages; return b; },
    });
  }

  if (isRecord(bp.replace?.infra) && Object.keys(bp.replace.infra).length) {
    const entries = Object.entries(bp.replace.infra);
    const desc = entries.slice(0, 3).map(([k, v]) => `${INFRA_NAMES[k] ?? k}→${modelLabel(v)}`).join("、");
    items.push({
      id: "replace.infra",
      label: "升级设施替换",
      summary: `${desc}${entries.length > 3 ? ` 等 ${entries.length} 项` : ""}`,
      note: "清除升级设施替换",
      clear: (b) => { if (isRecord(b.replace)) delete b.replace.infra; return b; },
    });
  }

  if (isRecord(bp.replace?.works) && Object.keys(bp.replace.works).length) {
    const entries = Object.entries(bp.replace.works);
    const desc = entries.slice(0, 3).map(([k, v]) => `${WORK_NAMES[k] ?? k}→${modelLabel(v)}`).join("、");
    items.push({
      id: "replace.works",
      label: "专长建筑替换",
      summary: `${desc}${entries.length > 3 ? ` 等 ${entries.length} 项` : ""}`,
      note: "清除专长建筑替换",
      clear: (b) => { if (isRecord(b.replace)) delete b.replace.works; return b; },
    });
  }

  return items;
}

export function PlanTab({ rt, island, style, hostOk }) {
  const id = island.id;
  const bp = islandBp(rt, id) ?? {};
  const look = style.houseStyle;
  const plan = isRecord(bp.plan) ? bp.plan : {};
  const kind = plan.kind ?? null;
  const effKind = kind ?? PLAN_OF_STYLE[look] ?? "organic";
  const set = (path, value, note) => editBlueprint(rt, id, (b) => {
    const [a, k] = path;
    if (k === undefined) { if (value === undefined) delete b[a]; else b[a] = value; return b; }
    b[a] = { ...(isRecord(b[a]) ? b[a] : {}) };
    if (value === undefined) delete b[a][k]; else b[a][k] = value;
    return b;
  }, note);
  const fillersHere = FILLER_IDS[look] ?? [];
  const leisureHere = LEISURE_IDS[look] ?? [];
  const exF = new Set(Array.isArray(bp.fillers?.exclude) ? bp.fillers.exclude : []);
  const exL = new Set(Array.isArray(bp.leisure?.exclude) ? bp.leisure.exclude : []);
  const onF = new Set(fillersHere.filter((f) => !exF.has(f)));
  const onL = new Set(leisureHere.filter((f) => !exL.has(f)));
  const toggle = (field, cur, fid, on) => set([field, "exclude"], (() => {
    const next = new Set(cur);
    if (on) next.delete(fid); else next.add(fid);
    return next.size ? [...next] : undefined;
  })(), on ? `放回 ${FILLER_NAMES[fid] ?? LEISURE_NAMES[fid] ?? fid}` : `不要 ${FILLER_NAMES[fid] ?? LEISURE_NAMES[fid] ?? fid}`);
  const changed = PLAN_FIELDS.some((k) => bp[k] !== undefined);
  const disabled = !hostOk;
  const growthOk = hostHas(rt.blueprints?.host, "blueprint.growth");
  const recipeOk = hostHas(rt.blueprints?.host, "blueprint.recipe");
  const recipeItems = recipeRuleItems(bp, rt.blueprints?.assets);
  const planChoices = { ...PLAN_NAMES, ...(kind === "ringGrid" ? EXTRA_PLAN_NAMES : {}) };
  return (
    <div className={`dpl-mk-tabp${disabled ? " off" : ""}`}>
      {!hostOk ? <p className="dpl-mk-warn"><Icon name="warn" size={13} />规划要宿主帮忙保存：重启一次 DSH 之后就能用。</p> : null}
      <section className="dpl-mk-sec">
        <h3 className="dpl-mk-l">成长时<small>岛升级后，怎么决定新长出哪些建筑和设施</small></h3>
        <Radios labelId="dpl-pl-growth" label="成长规则" value={growthOf(bp)} items={GROWTH_OPTIONS}
          disabled={disabled || !growthOk}
          onPick={(v) => set(["growth"], v === "style" ? undefined : v, `成长时：${GROWTH_NAMES[v]}`)} />
        {hostOk && !growthOk ? <p className="dpl-mk-warn"><Icon name="warn" size={13} />成长规则需要新版宿主支持：重启一次 DSH 后才能修改。</p> : null}
      </section>
      <section className="dpl-mk-sec" aria-labelledby="dpl-pl-recipe">
        <h3 className="dpl-mk-l" id="dpl-pl-recipe">AI 生成配方<small>分区、天际线、锚点、微簇与替换规则</small></h3>
        {recipeItems.length ? (
          <ul className="dpl-recipe-list">
            {recipeItems.map((item) => (
              <li key={item.id} className="dpl-recipe-row">
                <div className="dpl-recipe-m">
                  <b>{item.label}</b>
                  <span title={item.summary}>{item.summary}</span>
                </div>
                <button type="button" className="dpl-btn small dpl-recipe-clr" disabled={disabled || !recipeOk}
                  aria-label={`清除${item.label}`}
                  onClick={() => editBlueprint(rt, id, item.clear, item.note)}>
                  清除
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="dpl-note">当前蓝图没有自定义 AI 生成配方，规划器按风格默认排布。</p>
        )}
        {hostOk && !recipeOk ? <p className="dpl-mk-warn"><Icon name="warn" size={13} />AI 生成配方需要新版宿主支持：重启一次 DSH 后才能修改。</p> : null}
      </section>
      <section className="dpl-mk-sec">
        <h3 className="dpl-mk-l">街道和地块<small>没选的都跟着风格走；换风格时，这里定下的会留着</small></h3>
        <Radios labelId="dpl-pl-kind" label="规划方式" value={kind ?? FOLLOW} disabled={disabled}
          items={[{ id: FOLLOW, label: `跟随风格（${PLAN_NAMES[PLAN_OF_STYLE[look]] ?? "自然生长"}）` }, ...Object.entries(planChoices).map(([k, n]) => ({ id: k, label: n }))]}
          onPick={(v) => set(["plan", "kind"], v === FOLLOW ? undefined : v, v === FOLLOW ? "规划方式跟随风格" : `规划方式：${planChoices[v]}`)} />
        <RangeRow id="dpl-pl-turn" label="转向" small={NO_AXIS.has(effKind) ? `${planChoices[effKind] ?? effKind}没有主轴，转了也一样` : "整个城镇绕岛心转"}
          min={-180} max={180} step={5} value={Number.isFinite(plan.turn) ? plan.turn : null} def={0} fmt={(v) => `${v}°`} clearText="不转"
          disabled={disabled || NO_AXIS.has(effKind)}
          onChange={(v) => set(["plan", "turn"], v === 0 ? undefined : v, `转向 ${v}°`)} onClear={() => set(["plan", "turn"], undefined, "不转")} />
        <RangeRow id="dpl-pl-den" label="自带建筑的疏密" small="只管空着的地块；一栋都不要就把下面的上限设成 0"
          min={0} max={100} step={5} value={Number.isFinite(plan.density) ? Math.round(plan.density * 100) : null} def={50} fmt={(v) => `${v}%`} clearText="跟随等级"
          disabled={disabled} onChange={(v) => set(["plan", "density"], v / 100, `疏密 ${v}%`)} onClear={() => set(["plan", "density"], undefined, "疏密跟随等级")} />
        <Radios labelId="dpl-pl-plaza" label="广场" value={plan.plaza ?? "normal"} disabled={disabled}
          items={Object.entries(PLAZA_NAMES).map(([k, n]) => ({ id: k, label: n }))}
          onPick={(v) => set(["plan", "plaza"], v === "normal" ? undefined : v, `广场：${PLAZA_NAMES[v]}`)} />
      </section>
      <section className="dpl-mk-sec">
        <h3 className="dpl-mk-l">岛的形状<small>小岛的形状会温和一些，岛越大越明显</small></h3>
        <Radios labelId="dpl-pl-shape" label="轮廓" value={typeof plan.shape === "string" && plan.shape !== "auto" ? plan.shape : FOLLOW} disabled={disabled}
          items={[{ id: FOLLOW, label: "随机（按岛定）" }, ...Object.entries(SHAPE_NAMES).map(([k, n]) => ({ id: k, label: n }))]}
          onPick={(v) => set(["plan", "shape"], v === FOLLOW ? undefined : v, v === FOLLOW ? "形状随机" : `形状：${SHAPE_NAMES[v]}`)} />
      </section>
      <section className="dpl-mk-sec">
        <h3 className="dpl-mk-l">海岸</h3>
        <Radios labelId="dpl-pl-coast" label="岸边的样子" value={typeof bp.coast === "string" ? bp.coast : FOLLOW} disabled={disabled}
          items={[{ id: FOLLOW, label: `跟随风格（${COAST_NAMES[COAST_OF_STYLE[look]] ?? "沙滩"}）` }, ...Object.entries(COAST_NAMES).map(([k, n]) => ({ id: k, label: n }))]}
          onPick={(v) => set(["coast"], v === FOLLOW ? undefined : v, v === FOLLOW ? "海岸跟随风格" : `海岸：${COAST_NAMES[v]}`)} />
      </section>
      {fillersHere.length ? (
        <section className="dpl-mk-sec">
          <h3 className="dpl-mk-l">这种风格自带的建筑<small>点一下不要它，再点放回来</small></h3>
          <Toggles labelId="dpl-pl-fil" label="要哪些" items={fillersHere.map((f) => ({ id: f, label: FILLER_NAMES[f] ?? f }))} on={onF} disabled={disabled}
            onToggle={(f, on) => toggle("fillers", exF, f, on)} />
          <Radios labelId="dpl-pl-max" label="最多几栋" value={Number.isInteger(bp.fillers?.max) ? bp.fillers.max : FOLLOW} disabled={disabled}
            items={MAX_OPTIONS.map((m) => ({ id: m, label: m === FOLLOW ? "不限" : `${m} 栋` }))}
            onPick={(v) => set(["fillers", "max"], v === FOLLOW ? undefined : v, v === FOLLOW ? "自带建筑不限" : `自带建筑最多 ${v} 栋`)} />
          <Radios labelId="dpl-pl-lm" label="地标" value={typeof bp.landmark === "string" ? bp.landmark : FOLLOW} disabled={disabled}
            items={[{ id: FOLLOW, label: "跟随风格" }, ...fillersHere.map((f) => ({ id: f, label: FILLER_NAMES[f] ?? f }))]}
            onPick={(v) => set(["landmark"], v === FOLLOW ? undefined : v, v === FOLLOW ? "地标跟随风格" : `地标：${FILLER_NAMES[v] ?? v}`)} />
        </section>
      ) : null}
      {leisureHere.length ? (
        <section className="dpl-mk-sec">
          <h3 className="dpl-mk-l">休闲设施<small>闲着的人去玩的地方</small></h3>
          <Toggles labelId="dpl-pl-lei" label="要哪些" items={leisureHere.map((f) => ({ id: f, label: LEISURE_NAMES[f] ?? f }))} on={onL} disabled={disabled}
            onToggle={(f, on) => toggle("leisure", exL, f, on)} />
        </section>
      ) : null}
      <div className="dpl-mk-row">
        <Btn onClick={() => resetPlan(rt, id)} disabled={disabled || !changed} title={changed ? "规划全部回到跟随风格（外观、摆放的模型不动）" : "现在就是默认的规划"}>
          <Icon name="reset" size={14} />规划恢复默认
        </Btn>
      </div>
    </div>
  );
}
