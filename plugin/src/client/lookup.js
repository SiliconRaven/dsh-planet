// Read-only lookups over a World (docs/M1-contracts.md §2) for the cards and the inbox.

const BUSY = new Set(["waiting", "working", "error"]);

/**
 * Memoised per World: island by id, resident → island, inbox by session. Every planet's islands and
 * people (a world shown on one planet keeps the others in allIslands / allPeople, model/planets.js),
 * the shown planet's own copies first (in continent mode they are the laid-out ones).
 */
const cache = new WeakMap();
export function indexOf(world) {
  let ix = cache.get(world);
  if (ix) return ix;
  const islandById = new Map((world.allIslands ?? []).map((i) => [i.id, i]));
  for (const i of world.islands) islandById.set(i.id, i);
  const personById = new Map((world.allPeople ?? []).map((p) => [p.id, p]));
  for (const p of world.people) personById.set(p.id, p);
  const residentById = new Map();
  for (const [islandId, list] of Object.entries(world.residents ?? {})) {
    for (const r of list) residentById.set(r.id, { ...r, islandId });
  }
  const inboxBySession = new Map(world.inbox.map((it) => [it.sessionId, it]));
  ix = { islandById, personById, residentById, inboxBySession };
  cache.set(world, ix);
  return ix;
}

/**
 * Everything the person card shows, whether the person is outside (world.people)
 * or indoors / over the cap (world.residents only: no tool or pending there).
 */
export function personView(world, id) {
  const ix = indexOf(world);
  const p = ix.personById.get(id);
  const r = ix.residentById.get(id);
  if (!p && !r) return null;
  const islandId = p?.islandId ?? r.islandId;
  return {
    id,
    islandId,
    island: ix.islandById.get(islandId) ?? null,
    title: p?.title ?? r.title,
    state: p?.state ?? r.state,
    line: p?.line ?? r.line,
    updatedAt: p?.updatedAt ?? r.updatedAt,
    cwd: p?.cwd ?? r?.cwd ?? null,
    sub: p?.sub === true,
    free: p?.free === true,
    subState: p?.subState ?? null,
    parentId: p?.parentId ?? null,
    parentName: p?.parentName ?? null,
    homeIslandId: p?.homeIslandId ?? islandId,
    outdoor: Boolean(p),
    pending: p?.pending ?? null,
    inbox: ix.inboxBySession.get(id) ?? null,
  };
}

export function islandView(world, islandId) {
  const ix = indexOf(world);
  const island = ix.islandById.get(islandId);
  if (!island) return null;
  const residents = world.residents?.[islandId] ?? [];
  const counts = { working: 0, waiting: 0, error: 0, done: 0, idle: 0 };
  for (const r of residents) counts[r.state] = (counts[r.state] ?? 0) + 1;
  const order = { waiting: 0, error: 1, working: 2 };
  const busy = residents.filter((r) => BUSY.has(r.state)).sort((a, b) => order[a.state] - order[b.state] || b.updatedAt - a.updatedAt);
  return { island, residents, counts, busy, recent: residents.slice(0, 5) };
}

export function houseView(world, islandId, house) {
  const island = indexOf(world).islandById.get(islandId);
  if (!island) return null;
  const residents = (world.residents?.[islandId] ?? []).filter((r) => r.house === house);
  return { island, house, residents };
}

export function buildingView(world, sel) {
  const island = indexOf(world).islandById.get(sel.islandId);
  if (!island || !sel.building) return null;
  const b = sel.building;
  const residents = b.kind === "house" && Number.isInteger(b.houseIndex)
    ? (world.residents?.[sel.islandId] ?? []).filter((r) => r.house === b.houseIndex)
    : [];
  return { island, islandId: sel.islandId, id: sel.id ?? b.id, building: b, residents };
}

/** The card for a selection, or null when what it points at is gone. */
export function resolveSelection(world, sel) {
  if (!world || !sel) return null;
  if (sel.kind === "person") {
    const v = personView(world, sel.id);
    return v ? { kind: "person", ...v } : null;
  }
  if (sel.kind === "house") {
    const v = houseView(world, sel.islandId, sel.house);
    return v ? { kind: "house", ...v } : null;
  }
  if (sel.kind === "building") {
    const v = buildingView(world, sel);
    return v ? { kind: "building", ...v } : null;
  }
  if (sel.kind === "island") {
    const v = islandView(world, sel.islandId);
    return v ? { kind: "island", ...v } : null;
  }
  return null;
}

/** "C:/…/workspace/dsh_plugins": keep the drive / root and as many trailing segments as fit. */
export function shortPath(p, max = 32) {
  if (typeof p !== "string" || p.length <= max) return p;
  const sep = p.includes("\\") && !p.includes("/") ? "\\" : "/";
  const parts = p.split(/[\\/]+/);
  const head = parts[0];
  let tail = parts[parts.length - 1];
  for (let i = parts.length - 2; i > 0; i--) {
    const next = parts[i] + sep + tail;
    if (`${head}${sep}…${sep}${next}`.length > max) break;
    tail = next;
  }
  return `${head}${sep}…${sep}${tail}`;
}

export const sameSelection = (a, b) => {
  if (a === b) return true;
  if (!a || !b || a.kind !== b.kind) return false;
  if (a.kind === "building") {
    return a.id === b.id && a.islandId === b.islandId
      && a.building?.x === b.building?.x && a.building?.z === b.building?.z && a.building?.yaw === b.building?.yaw;
  }
  return a.id === b.id && a.islandId === b.islandId && a.house === b.house;
};
