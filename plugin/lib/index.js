/**
 * dsh-planet — Host half: debug-panel report/command routes, the character pack routes, and the
 * plugin's own session projection and summaries (docs/M3b-world.md §8.1).
 *
 * The planet itself is client-only. The Host half exists so the probe can leave its
 * measurements somewhere a developer can read without opening devtools:
 *
 *   POST /api/dsh-planet/probe/report   -> ~/.dsh/dsh-planet/probe-report.json (overwrite)
 *   GET  /api/dsh-planet/probe/command  <- ~/.dsh/dsh-planet/probe-command.json (if present)
 *
 * and so the planet does not depend on dsh-agent-pulse:
 *
 *   session projection `dshPlanet`      (lib/host-projection.js: agentPulse's view + lifetime totals)
 *   GET  /api/dsh-planet/project-size?paths= (lib/host-project-size.js: file counts of project folders)
 *   POST /api/dsh-planet/history-totals     (lib/host-history.js: growth of conversations older than the plugin)
 *   GET  /api/dsh-planet/summaries?ids= (lib/host-summaries.js, lib/host-summary-store.js:
 *                                        one-line summaries in ~/.dsh/dsh-planet/summaries/)
 *
 * The dshPlanet Cordis service lets other Host plugins publish to the planet. The client reads
 * its feed and manages source preferences at /api/dsh-planet/mods (docs/mod-api.md).
 *
 * Route shape follows dsh-agent-pulse (`ctx.connection.fetch.register`, /api prefix, exact paths,
 * login required). The probe routes read and write no session contents; the summaries keep one line
 * per turn and never log prompt or summary text.
 */
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { packRoutes } from "./host-packs.js";
import { def as projectionDef } from "./host-projection.js";
import { startSummaries } from "./host-summaries.js";
import { projectSizeRoutes } from "./host-project-size.js";
import { createHistoryTotals } from "./host-history.js";
import { createModHost } from "./host-mods.js";
import { createAssetHost } from "./host-assets.js";
import { createAssetUsageLookup } from "./host-asset-usage.js";
import { createBlueprintHost, registerBlueprintTools } from "./host-blueprints.js";
import { createPresetHost } from "./host-presets.js";
import { createDraftHost } from "./host-drafts.js";
import { createBundleHost } from "./host-bundles.js";
import { recoverBundleImport } from "./host-bundle-transaction.js";
import { registerPlanetCommand } from "./host-planet-command.js";

/** the /planet command in DSH conversations (AI island redesign); with the client's 「让 AI 改」 (AI_ISLAND) */
const PLANET_COMMAND = true;
import { resolveStoreDir } from "./host-summary-store.js";
import { createWalletHost } from "./host-wallet.js";
import { createWalletUsageReader, walletUsageProjection } from "./host-wallet-usage.js";
import { createIslandSnapshot } from "./host-island-snapshot.js";
import { createIslandRenderer } from "./host-island-render.js";
import { createAssetRenderer } from "./host-asset-render.js";
import { registerIslandTools } from "./host-island-tools.js";

export const name = "dsh-planet";
// sessions / sessionProjections: verified present in DSH by dsh-agent-pulse (same inject list);
// `llm` is optional and taken through ctx.inject in host-summaries.js.
export const inject = ["connection", "sessions", "sessionProjections"];

/** What this host can do; keep in step with HOST_FEATURES_NEEDED in src/shared/hostFeatures.js. */
export const HOST_FEATURES = Object.freeze(["presets.placements", "blueprint.remove", "blueprint.growth", "blueprint.recipe", "wallet", "island.view", "summaries.settings", "mods.planets", "history.totals"]);

const MAX_REPORT_BYTES = 512 * 1024;

const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { "content-type": "application/json", "cache-control": "no-store" },
});

function registerRoutes(ctx, routes, label) {
  ctx.effect(() => {
    const disposers = routes.map(route => ctx.connection.fetch.register(route)).filter(d => typeof d === "function");
    return () => { for (const dispose of disposers) dispose(); };
  }, label);
}

/**
 * @param {any} ctx
 * @param {{ storeDir?: string, summary?: object }} [config]  storeDir: where summaries are kept
 *   (default ~/.dsh/dsh-planet); summary: overrides of SUMMARY_DEFAULTS (lib/host-settings.js)
 */
export function apply(ctx, config) {
  const dir = join(homedir(), ".dsh", "dsh-planet");
  const reportPath = join(dir, "probe-report.json");
  const commandPath = join(dir, "probe-command.json");
  const hostInfo = { platform: process.platform, pid: process.pid, startedAt: Date.now() };

  const routes = [
    {
      // What this host can do (src/shared/hostFeatures.js): a client hot-reloaded after an update
      // checks it before acting as if the host had changed too, and asks for a restart until it has.
      path: "/api/dsh-planet/host",
      methods: ["GET"],
      requestBody: "buffered",
      fetch() { return json({ features: HOST_FEATURES, startedAt: hostInfo.startedAt }); },
    },
    {
      path: "/api/dsh-planet/probe/report",
      methods: ["POST"],
      requestBody: "buffered",
      async fetch(request) {
        const text = await request.text();
        if (text.length > MAX_REPORT_BYTES) return json({ error: "too large" }, 413);
        let body;
        try { body = JSON.parse(text); } catch { return json({ error: "bad json" }, 400); }
        mkdirSync(dir, { recursive: true });
        writeFileSync(reportPath, JSON.stringify({ host: hostInfo, receivedAt: Date.now(), ...body }, null, 2));
        return json({ ok: true });
      },
    },
    {
      path: "/api/dsh-planet/probe/command",
      methods: ["GET"],
      requestBody: "buffered",
      fetch() {
        if (!existsSync(commandPath)) return json({});
        try { return json(JSON.parse(readFileSync(commandPath, "utf8"))); }
        catch { return json({ error: "unreadable command file" }); }
      },
    },
  ];
  // character packs (models) and animation sets: GET /api/dsh-planet/packs, /api/dsh-planet/packs/file
  routes.push(...packRoutes());

  // our own session projection (the planet reads values.dshPlanet, else agent-pulse's agentPulse)
  ctx.sessionProjections.register(projectionDef);
  ctx.sessionProjections.register(walletUsageProjection);

  // one-line summaries: GET /api/dsh-planet/summaries?ids=a,b
  const storeDir = resolveStoreDir(config);
  if (process.platform === "linux" && (process.env.WSL_DISTRO_NAME || process.env.WSL_INTEROP) && !storeDir.startsWith("/mnt/")) {
    ctx.logger?.warn?.("[dsh-planet] summary store is not on a Windows drive; a Windows UI will not see this Host's summaries (set config.storeDir)");
  }
  routes.push(...startSummaries(ctx, { storeDir, configSummary: config?.summary }).routes);

  // project sizes for islands that grow by them: GET /api/dsh-planet/project-size?paths=[…]
  routes.push(...projectSizeRoutes());

  const mods = createModHost(storeDir, { warn: (message) => ctx.logger?.warn?.(message) });
  ctx.provide("dshPlanet", mods.service);
  routes.push(...mods.routes);

  const warn = (message) => ctx.logger?.warn?.(message);
  const recovered = recoverBundleImport(storeDir, warn);
  const assets = createAssetHost(storeDir, {
    warn, hideUncommittedBundles: !recovered.ok && recovered.unpublished,
    usedBy: id => assetUsage(id),
    // Match the existing writer order: bundle import holds assets before presets; a preset
    // can update a draft, and adopting the draft writes the live blueprint.
    withReferenceLock: task => presets.withReferenceLock(() => drafts.withReferenceLock(() => blueprints.withReferenceLock(task))),
  });
  const blueprints = createBlueprintHost(storeDir, {
    warn, assetIds: assets.ids, blockedIds: assets.blockedIds,
    writeAgentDraft: (key, blueprint, context) => drafts.put(key, blueprint, context),
  });
  const islandSnapshot = createIslandSnapshot(blueprints, assets);
  const drafts = createDraftHost(storeDir, blueprints, {
    warn, inspectPlacements: islandSnapshot.warnings, inspectQuality: islandSnapshot.quality,
    assets, usedBy: id => assetUsage(id),
  });
  const presets = createPresetHost(storeDir, blueprints, { warn, applyAgentPreset: drafts.applyPreset });
  const assetUsage = createAssetUsageLookup(blueprints, drafts, presets);
  const bundles = createBundleHost({ assets, presets });
  const render = createIslandRenderer({ readModel: assets.readModel });
  const renderAsset = createAssetRenderer({ readModel: assets.readModel });
  registerBlueprintTools(ctx, blueprints, { assets, presets, drafts, bundles,
    registerViewTools: scope => registerIslandTools(scope, {
      read: (key, draft, level) => islandSnapshot.read(key, draft, drafts, level),
      render,
      renderAsset,
      assets,
      personHeight: () => blueprints.islands().personHeight ?? 0.036,
    }),
  });
  // (/planet goes with the client's 「让 AI 改」 (src/client/features.js AI_ISLAND): off 2026-11-27, on 2026-11-28)
  if (PLANET_COMMAND) registerPlanetCommand(ctx, { presets, blueprints });
  routes.push(...assets.routes, ...blueprints.routes, ...presets.routes, ...drafts.routes, ...bundles.routes);
  // Historical earnings require the persisted corpus, including sessions the desktop archived.
  ctx.inject(["sessionPersistence"], scope => {
    const wallet = createWalletHost({ storeDir, readEarned: createWalletUsageReader(scope, storeDir), warn });
    registerRoutes(scope, wallet.routes, "dsh-planet: wallet routes");
    // growth from conversations older than the plugin: POST /api/dsh-planet/history-totals (lib/host-history.js)
    registerRoutes(scope, createHistoryTotals(scope, storeDir, { warn }).routes, "dsh-planet: history totals routes");
  });
  ctx.effect(() => {
    const timer = setInterval(mods.sweep, 60_000);
    timer.unref?.();
    return () => clearInterval(timer);
  }, "dsh-planet: expire mod content");

  // Fetch routes are owned by the connection's context, so dispose them with our fiber
  // (same pattern as dsh-agent-pulse lib/index.js:92-98).
  registerRoutes(ctx, routes, "dsh-planet: routes");
}
