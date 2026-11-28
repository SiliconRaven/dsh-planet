/**
 * 总入口 (decision 63): every page in DSH's sidebar, in two groups — DSH's own pages and other
 * plugins' — so the planet can be the one place to start from. A page opens with layout.selectPanel
 * (it leaves the planet; 星球 in the sidebar, or the launcher on that page, brings you back).
 *
 * Pages are the `sidebar.panellist` entries; an entry's `id` is its `main` key (docs: dsh-client-ui-
 * sidebar syncPanels). Slot entries carry no reliable owner, so DSH's own pages are known by id:
 * 插件 (dsh-client-ui-plugin-manager, "plugins") and 自动化任务 (dsh-client-ui-schedule, "schedules").
 */
export const OWN_PAGES = Object.freeze(["plugins", "schedules"]);
const SELF = "dsh-planet";

const labelOf = (l, id) => {
  try { const v = typeof l === "function" ? l() : l; return typeof v === "string" && v.trim() ? v.trim() : id; } catch { return id; }
};

/**
 * entries: [{ component, options: { id, order, label } }] → { own: [...], others: [...] }, each
 * page { id, label, order, Icon }; the planet itself left out; DSH's own first by their order.
 */
export function groupPages(entries) {
  const pages = [];
  const seen = new Set();
  for (const e of entries ?? []) {
    const id = e?.options?.id;
    if (typeof id !== "string" || !id || id === SELF || seen.has(id)) continue;
    seen.add(id);
    pages.push({ id, label: labelOf(e.options.label, id), order: Number.isFinite(e.options.order) ? e.options.order : 0, Icon: typeof e.component === "function" ? e.component : null });
  }
  pages.sort((a, b) => a.order - b.order || a.label.localeCompare(b.label, "zh"));
  return { own: pages.filter((p) => OWN_PAGES.includes(p.id)), others: pages.filter((p) => !OWN_PAGES.includes(p.id)) };
}

/** Watch the sidebar's pages (and their labels, which follow the locale); cb(groups). → dispose */
export function watchPages(ctx, cb) {
  const slots = ctx?.slots;
  if (!slots || typeof slots.entriesOfSlot !== "function") { cb({ own: [], others: [] }); return () => {}; }
  const sync = () => {
    try { cb(groupPages(slots.entriesOfSlot("sidebar.panellist"))); } catch { cb({ own: [], others: [] }); }
  };
  sync();
  const offs = [];
  try { offs.push(slots.subscribe("sidebar.panellist", sync)); } catch { /* older DSH: a snapshot only */ }
  try { if (typeof ctx.locale?.subscribe === "function") offs.push(ctx.locale.subscribe(sync)); } catch { /* no locale service */ }
  return () => { for (const off of offs) { try { off?.(); } catch { /* already gone */ } } };
}
