// Build the Speedy Bites OWNER app client bundle for the standalone deploy.
//
// This replicates @hatch/space-sdk's buildClient() config exactly (same
// entrypoint, outdir layout, minify, defines, asset naming, tailwind plugin,
// asset-URL re-prefixing) but writes to the deploy package's
// client-dist-owner/ instead of the artifact's client/dist/. It deliberately
// does NOT call the SDK build (which is guarded to the artifact pipeline) and
// does NOT touch the live Muse artifact.
//
// The full food-delivery-app (Order + Mera Order + Rider + Owner tabs) lives
// at /owner/ since the 2026-12-03 scope fix — root / is now a chooser page,
// and /owner/ has its own manifest + scope /owner/ + SW, disjoint from the
// /customer/, /rider/ and /vendor/ apps (replaces tools/build-client.mjs,
// which built the same app for root /).
//
// Usage (from the app directory ~/workspace/ts-spaces/food-delivery-app):
//   bun ~/workspace/goals/speedy-bites-hosting/deploy/tools/build-client-owner.mjs
//
// Output: ~/workspace/goals/speedy-bites-hosting/deploy/client-dist-owner/

import { basename, join } from "node:path";
import { readFile } from "node:fs/promises";
import tailwindPlugin from "/home/hatch/workspace/ts-spaces/food-delivery-app/node_modules/bun-plugin-tailwind/index.js";

const APP_DIR = "/home/hatch/workspace/ts-spaces/food-delivery-app";
const OUTDIR = "/home/hatch/workspace/goals/speedy-bites-hosting/deploy/client-dist-owner";
const ENTRY = join(APP_DIR, "client/index.html");

const spaceJson = JSON.parse(await readFile(join(APP_DIR, "space.json"), "utf8"));
const platformVersion = typeof spaceJson.platformVersion === "number" ? spaceJson.platformVersion : 0;

const result = await Bun.build({
  entrypoints: [ENTRY],
  outdir: OUTDIR,
  minify: true,
  define: {
    "process.env.NODE_ENV": JSON.stringify("production"),
    __HATCH_SPACE_PLATFORM_VERSION__: JSON.stringify(platformVersion),
  },
  naming: {
    asset: "assets/[name]-[hash].[ext]",
    chunk: "assets/[name]-[hash].[ext]",
    entry: "[name].[ext]",
  },
  plugins: [tailwindPlugin],
});

if (!result.success) {
  for (const log of result.logs) console.error(log);
  throw new Error("client build failed; see logged diagnostics");
}

const assetFiles = result.outputs
  .filter((o) => o.kind === "asset")
  .map((o) => basename(o.path));
for (const output of result.outputs) {
  if (!/\.(js|css|html)$/.test(output.path)) continue;
  let text = await output.text();
  let changed = false;
  for (const name of assetFiles) {
    const bare = `./${name}`;
    if (text.includes(bare)) {
      text = text.split(bare).join(`./assets/${name}`);
      changed = true;
    }
  }
  if (changed) await Bun.write(output.path, text);
}

// PWA guarantee (2026-12-03, scope fix): served index.html mein manifest
// ka STATIC link hona chahiye — Chrome manifest ko page parse karte waqt
// dhoondta hai; sirf main.tsx ki runtime injection mobile Chrome par
// beforeinstallprompt se pehle nahi pahunchti thi. Source index.html mein
// link nahi likha (Bun ka HTML bundler absolute link ko file samajh kar
// build fail kar deta hai) — is liye yahan se inject hota hai. Idempotent.
const indexPath = join(OUTDIR, "index.html");
let indexHtml = await Bun.file(indexPath).text();
const manifestLink = `<link rel="manifest" href="/owner/manifest-owner.webmanifest" />`;
if (!indexHtml.includes('rel="manifest"')) {
  if (!indexHtml.includes("</head>")) throw new Error(`no </head> in ${indexPath}`);
  indexHtml = indexHtml.replace("</head>", `  ${manifestLink}\n  </head>`);
  await Bun.write(indexPath, indexHtml);
  console.log(`  manifest link injected -> index.html`);
} else {
  console.log(`  manifest link already present in index.html`);
}

console.log(`client built (owner) -> ${OUTDIR}`);
for (const o of result.outputs) console.log("  ", o.path.replace(OUTDIR + "/", ""));
