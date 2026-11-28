#!/usr/bin/env node
// Build the client bundles and host-layout.js (a Node bundle of the same island planner).
//
//   node tools/build.mjs [--no-minify]            → dist/   (dev/harness.html loads this)
//   node tools/build.mjs --release [--no-minify]  → lib/    (what DSH loads; DSH hot-reloads it)
//   --only client | --only three                  build just one of the two files
//
// Both are esbuild cjs bundles wrapped the way first-party DSH modules register themselves
// (dsh-client-ui-sidebar-terminal/lib/client.terminal.js:1-4). `react` stays external and comes
// from DSH's module table through the factory's `require`. DSH derives the chunk's ?rev= from
// client.js's mtime/ctime/size, so both files are rewritten on every build with the same BUILD id;
// the client compares it with the chunk's and the debug panel shows a mismatch.
import { build } from "esbuild";
import { mkdirSync, writeFileSync, statSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const minify = !process.argv.includes("--no-minify");
const outDir = join(root, process.argv.includes("--release") ? "lib" : "dist");
const d = new Date();
const pad = (n) => String(n).padStart(2, "0");
const buildId = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;

async function bundle(entry, external) {
  const result = await build({
    entryPoints: [join(root, entry)],
    bundle: true,
    format: "cjs",
    platform: "browser",
    target: "es2020",
    minify,
    write: false,
    legalComments: "none",
    external,
    jsx: "transform",
    jsxFactory: "React.createElement",
    jsxFragment: "React.Fragment",
    loader: { ".js": "jsx" },
    define: { __BUILD_ID__: JSON.stringify(buildId) },
    logLevel: "warning",
  });
  return result.outputFiles[0].text;
}

function wrap(body, chunk) {
  return `window.__ModuleLoader__.load({
	id: "dsh-planet",${chunk ? `\n\tchunk: ${JSON.stringify(chunk)},` : ""}
	factory: (require) => {
		var module = { exports: {} };
		var exports = module.exports;
${body}
		return module.exports;
	}
});
`;
}

const onlyArg = process.argv.indexOf("--only");
const only = onlyArg > 0 ? process.argv[onlyArg + 1] : null;
if (only && only !== "client" && only !== "three") throw new Error("--only client | three");
const outputs = [];
const THREE_NOTICE = "/*! Includes three.js (MIT License, Copyright (c) 2010-2024 three.js authors). Full text in THIRD_PARTY_LICENSES.md */\n";
if (only !== "client") outputs.push({ file: "client.three.js", src: THREE_NOTICE + wrap(await bundle("src/scene/index.js", []), "client.three.js") });
if (!only) {
  const result = await build({
    entryPoints: [join(root, "src/scene/islandLayoutHost.js")],
    bundle: true, format: "esm", platform: "node", target: "node20",
    minify, write: false, legalComments: "none",
  });
  outputs.push({ file: "host-layout.js", src: THREE_NOTICE + result.outputFiles[0].text });
}
if (only !== "three") outputs.push({ file: "client.js", src: wrap(await bundle("src/client/index.jsx", ["react"]), null) });
// Fail the build rather than ship a file that cannot parse. client.js is written last:
// its mtime bumps the chunk's rev in DSH.
for (const o of outputs) if (o.file !== "host-layout.js") new Function(o.src);
const kb = (n) => `${(n / 1024).toFixed(1)} KB`;
const outName = outDir.endsWith("lib") ? "lib" : "dist";
console.log(`build ${buildId} → ${outName}/`);
mkdirSync(outDir, { recursive: true });
for (const o of outputs) {
  const p = join(outDir, o.file);
  writeFileSync(p, o.src);
  console.log(`  ${outName}/${o.file.padEnd(16)} ${kb(statSync(p).size).padStart(9)}  (gzip ${kb(gzipSync(o.src).length)})`);
}
