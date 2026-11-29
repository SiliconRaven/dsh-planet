import { test } from "node:test";
import assert from "node:assert/strict";
import { registerIslandTools } from "../lib/host-island-tools.js";
import { createIslandRenderer } from "../lib/host-island-render.js";
import { posixBrowserPaths } from "../lib/host-island-browser.js";

function fixture({ modalities = ["text"], render, now } = {}) {
  const tools = new Map(), saved = [], reads = [];
  const services = {
    llm: { async resolveModelInfo(provider, model) {
      assert.deepEqual([provider, model], ["routed", "model"]);
      return { inputModalities: modalities };
    } },
    attachments: { imageLimits: { mediaTypes: ["image/png"] }, async saveImage(image) {
      saved.push(image);
      return { attachmentId: "test", mediaType: "image/png", bytes: image.data.length, width: 1280, height: 800 };
    } },
  };
  registerIslandTools({
    tools: { register: d => tools.set(d.name, d) }, get: key => services[key],
  }, {
    read: async (key, draft, level) => { reads.push(level === undefined ? [key, draft] : [key, draft, level]); return { snapshot: { key }, map: () => "O 广场\nP 摆放" }; },
    render: render ?? (() => assert.fail("browser should not have been opened")), now,
  });
  const tool = tools.get("planet_island_view");
  const ask = (args, id = "one") => tool.execute({ key: "ws:test", ...args }, { agent: {
    session: { id, requestHeader: () => ({ config: { provider: "routed", model: "model" } }) },
  } });
  return { ask, saved, reads, tool };
}

test("text-only AI and machines without a browser both get the actual island map", async () => {
  const noImage = fixture();
  assert.match((await noImage.ask({ draft: true })).text, /当前模型看不了图.*O 广场/s);
  assert.deepEqual(noImage.reads, [["ws:test", true]]);
  const noBrowser = fixture({ modalities: ["image"], render: async () => {
    throw Object.assign(new Error("missing edge"), { code: "browser_unavailable" });
  } });
  assert.match((await noBrowser.ask({})).text, /这台机器上没找到可用的浏览器.*P 摆放/s);
});

test("macOS and Linux hosts look for Chrome / Chromium / Edge in their usual places", () => {
  const mac = posixBrowserPaths("darwin", { HOME: "/Users/mu" });
  assert.equal(mac[0], "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome");
  assert.ok(mac.includes("/Users/mu/Applications/Chromium.app/Contents/MacOS/Chromium"));
  assert.ok(mac.includes("/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge"));
  const linux = posixBrowserPaths("linux", {});
  assert.equal(linux[0], "/usr/bin/google-chrome-stable");
  assert.ok(linux.includes("/usr/bin/chromium") && linux.includes("/usr/bin/microsoft-edge"));
  assert.ok(linux.every((p) => p.startsWith("/") && !p.startsWith("/snap/")));
});

test("view emits DSH image attachments in camera order and enforces per-session limits", async () => {
  let time = 0;
  const f = fixture({ modalities: ["image"], now: () => time, render: async (_data, angles) => angles.map(i => Buffer.from([i])) });
  const first = await f.ask({});
  assert.deepEqual(f.saved.map(i => i.data[0]), [0, 1, 2]);
  assert.deepEqual(f.tool.output.render({}, first).map(block => block.type), ["text", "image", "image", "image"]);
  for (let i = 1; i < 15; i++) await f.ask({ angles: 1 });
  assert.match((await f.ask({})).text, /每分钟最多/);
  assert.equal((await f.ask({ angles: 4 }, "other")).images.length, 4);
  time = 60000;
  assert.equal((await f.ask({ angles: 2 })).images.length, 2);
});

test("the temporary capture page serves only its selected island and referenced models", async () => {
  const id = "asset-a";
  let url;
  const render = createIslandRenderer({
    sceneBundle: new URL(import.meta.url),
    readModel: async actual => {
      assert.equal(actual, id);
      return { asset: { type: "blocks" }, bytes: Buffer.from("{}") };
    },
    capture: async origin => {
      url = origin;
      assert.match(origin, /^http:\/\/127\.0\.0\.1:/);
      assert.equal((await fetch(origin)).status, 200);
      const data = await (await fetch(origin + "data")).json();
      assert.equal(data.island.id, "ws:test");
      assert.equal((await fetch(new URL(data.assets[0].url, origin))).status, 200);
      assert.equal((await fetch(origin + "model/another")).status, 404);
      assert.equal((await fetch(origin + "data", { method: "POST" })).status, 404);
      assert.equal((await fetch(new URL("/data", origin))).status, 404);
      return [];
    },
  });
  await render({ island: { id: "ws:test" }, assets: [{ id, type: "blocks" }] }, [0]);
  await assert.rejects(() => fetch(url));
});

test("map and view can lay the island out as at another level (1/3/6), and refuse nonsense", async () => {
  const f = fixture({ modalities: ["image"], render: async (_data, angles) => angles.map(i => Buffer.from([i])) });
  const shot = await f.ask({ level: 3, angles: 1 });
  assert.match(shot.text, /按 3 级/);
  assert.deepEqual(f.reads.at(-1), ["ws:test", undefined, 3]);
  assert.match((await f.ask({ level: 9 })).text, /level 必须是 1 到 6/);
  assert.equal(f.reads.length, 1, "a bad level reads nothing");
});
