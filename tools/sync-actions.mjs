// Sync the server actions from the artifact source into the deploy package.
//
// The artifact's server/src/actions.ts is the source of truth. This script
// copies it verbatim EXCEPT the @hatch/space-sdk import, which is replaced
// by a tiny local shim (defineAction sirf spec ko wrap karta hai; z seedha
// zod se aata hai). Is se standalone server ko SDK dependency ki zaroorat
// nahi rehti.
//
// Usage (repo root ya kahin se bhi):
//   bun tools/sync-actions.mjs
//
// Output: server/actions.ts
// Jab bhi artifact ke actions badlein, ye script dobara chalani hai.

import { readFile, writeFile } from "node:fs/promises";

const SRC = "/home/hatch/workspace/ts-spaces/food-delivery-app/server/src/actions.ts";
const DEST = new URL("../server/actions.ts", import.meta.url).pathname;

const HEADER = `// GENERATED — DO NOT EDIT BY HAND.
// @ts-nocheck — generated snapshot hai; types artifact source
// (server/src/actions.ts) mein check hote hain, yahan sirf runtime chalta hai.
// Source: ~/workspace/ts-spaces/food-delivery-app/server/src/actions.ts
// (Speedy Bites artifact). Re-sync with: bun tools/sync-actions.mjs
//
// Farq sirf itna hai: @hatch/space-sdk ki jagah neeche aik chhota shim hai
// (defineAction + z). Baqi logic — validation, queries, Urdu error
// messages — bilkul waisa hi hai jaisa artifact mein hai.
//
// NOTE: verifyOwnerPin / ownerStatus ke handlers yahan Muse runtime ke liye
// fallback hain. Standalone server (server.ts) in dono actions ko HTTP layer
// par intercept karta hai: PIN milne par HttpOnly Owner cookie lagata hai aur
// ownerStatus cookie se check karta hai. Is liye in ke handlers standalone
// mein kabhi nahi chalte.
`;

let src = await readFile(SRC, "utf8");

const SDK_IMPORT = `import { defineAction, z, type ActionsModule } from "@hatch/space-sdk";`;
if (!src.includes(SDK_IMPORT)) {
  throw new Error(`expected SDK import line not found in ${SRC} — sync script needs updating`);
}
src = src.replace(
  SDK_IMPORT,
  `import { z } from "zod";

// Standalone shim — @hatch/space-sdk ka defineAction sirf spec object ko
// wrap karta hai (dekhein node_modules/@hatch/space-sdk/dist/server-contract.js).
type ActionSpec = {
  request: z.ZodTypeAny;
  response: z.ZodTypeAny;
  description?: string;
  // Handlers ko SDK ki tarah loosely type kiya gaya hai — asal ctx server.ts
  // se aata hai ({ db, invalidateQueries }), args zod request schema se.
  handler: (ctx: any, args: any) => unknown;
};
function defineAction<T extends ActionSpec>(spec: T) {
  return {
    __brand: "@hatch/space-sdk/Action/v1",
    request: spec.request,
    response: spec.response,
    ...(spec.description !== undefined ? { description: spec.description } : {}),
    handler: spec.handler,
  };
}`,
);

if (!src.endsWith("} satisfies ActionsModule;\n")) {
  throw new Error(`expected trailing "} satisfies ActionsModule;" in ${SRC} — sync script needs updating`);
}
src = src.slice(0, -"} satisfies ActionsModule;\n".length) + "};\n";

await writeFile(DEST, HEADER + "\n" + src);
console.log(`synced actions -> ${DEST}`);
