/** Only references that currently affect a player's island, preview or reusable preset count.
 * Revision history, step notes, and built-in IDs do not own a custom model. */
export function* assetReferences(blueprint) {
  if (!blueprint) return;
  const houses = blueprint.replace?.houses;
  const houseRefs = [];
  if (typeof houses === "string") {
    houseRefs.push(houses);
  } else if (Array.isArray(houses)) {
    houseRefs.push(...houses);
  } else if (houses && typeof houses === "object") {
    for (const val of Object.values(houses)) {
      if (typeof val === "string") houseRefs.push(val);
      else if (Array.isArray(val)) houseRefs.push(...val);
    }
  }
  const refs = [
    blueprint.landmark,
    ...houseRefs,
    ...Object.values(blueprint.replace?.fillers ?? {}),
    ...Object.values(blueprint.replace?.infra ?? {}),
    ...Object.values(blueprint.replace?.works ?? {}),
  ];
  for (const ref of refs) if (typeof ref === "string") yield ref.trim();
  for (const placement of blueprint.placements ?? []) {
    if (typeof placement?.asset === "string") yield placement.asset.trim();
  }
  if (blueprint.plan?.zones && typeof blueprint.plan.zones === "object") {
    for (const zone of Object.values(blueprint.plan.zones)) {
      for (const entry of zone?.pool ?? []) {
        const model = typeof entry === "string" ? entry : entry?.model;
        if (typeof model === "string") yield model.trim();
      }
    }
  }
  for (const anchor of blueprint.anchors ?? []) {
    if (typeof anchor?.model === "string") yield anchor.model.trim();
  }
  for (const vignette of blueprint.vignettes ?? []) {
    for (const part of vignette?.parts ?? []) {
      if (typeof part?.model === "string") yield part.model.trim();
    }
  }
  if (blueprint.template?.blocks && typeof blueprint.template.blocks === "object") {
    for (const block of Object.values(blueprint.template.blocks)) {
      for (const item of block?.items ?? []) {
        if (typeof item?.model === "string") yield item.model.trim();
      }
    }
  }
  if (blueprint.lots && typeof blueprint.lots === "object") {
    for (const lot of Object.values(blueprint.lots)) {
      if (typeof lot?.model === "string") yield lot.model.trim();
    }
  }
}

export function usesAsset(blueprint, id) {
  for (const ref of assetReferences(blueprint)) if (ref === id) return true;
  return false;
}

export function createAssetUsageLookup(blueprints, drafts, presets) {
  return function usedBy(id) {
    const titles = new Map(blueprints.islands().islands.map(island => [island.key, island.title]));
    const owner = (kind, key) => ({ kind, key, name: titles.get(key) || key });
    const users = blueprints.currentAssetKeys(id).sort().map(key => owner("island", key));
    const pending = drafts.list(), saved = presets.list();
    if (pending.ok === false || saved.ok === false) throw new Error("无法读取草稿或预设中的模型引用");
    for (const key of Object.keys(pending.drafts).sort()) {
      if (usesAsset(pending.drafts[key].blueprint, id)) users.push(owner("draft", key));
    }
    for (const p of saved.presets.sort((a, b) => a.id.localeCompare(b.id))) {
      if (usesAsset(p.blueprint, id)) users.push({ kind: "preset", id: p.id, name: p.name });
    }
    return users;
  };
}
