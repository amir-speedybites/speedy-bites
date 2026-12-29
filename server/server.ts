// Speedy Bites — standalone server (Render / local).
//
// Bun.serve par chalta hai:
// - Chaar split apps (client-dist-<app>/ + PWA files public-<app>/:
//   manifest-<app>.webmanifest, sw-<app>.js, icons/) — /customer, /rider,
//   /vendor, /owner — har app ka apna manifest + scope, disjoint.
// - Root / sirf chooser page hai (chooser.html) — koi app nahi.
// - POST /actions — Muse SDK client ke contract ke mutabiq:
//   request {action, args, actionCallId} -> success {data} / error {error}.
//   Request validation fail ho to 400 {error: "invalid args: [...]"}.
// - Owner PIN: verifyOwnerPin / ownerStatus HTTP layer par intercept hote
//   hain (cookie lagana/check karna); Owner wali actions ke liye valid
//   Owner cookie zaroori hai.
//
// Env vars:
//   DATABASE_URL  Neon Postgres connection string (production)
//   PG_LITE=1     local testing: embedded PGlite (koi server nahi chahiye)
//   OWNER_PIN     Owner tab ka PIN (zaroori — baghair is ke Owner band hai)
//   PORT          default 3000 (Render khud set karta hai)

import { join, normalize, extname } from "node:path";
import { Actions } from "./actions";
import { openDb, type AppDb } from "./db";
import {
  checkPin,
  isOwnerToken,
  isPinConfigured,
  issueOwnerToken,
  ownerCookieHeader,
  parseOwnerToken,
  pinAttemptAllowed,
  recordPinFailure,
  recordPinSuccess,
} from "./owner-auth";

const ROOT = import.meta.dir;
// Split apps (2026-12-03): EK hi service, chaar frontends — /customer,
// /rider, /vendor, /owner. Har app ka apna client-dist-* + public-* hai
// (apna manifest + SW, alag installable). Root (/) sirf chooser page hai
// (chooser.html) — koi app nahi, koi manifest/scope nahi.
// SCOPE FIX (2026-12-03): pehle full app root / par thi (scope /) aur
// Chrome usi installed app ke andar /customer waghera khol deta tha —
// is liye full app ab /owner/ par hai (scope /owner/) aur chaaron scopes
// disjoint hain: /customer/, /rider/, /vendor/, /owner/.
const APP_DIRS: Record<string, { dist: string; publicDir: string }> = {
  customer: {
    dist: join(ROOT, "..", "client-dist-customer"),
    publicDir: join(ROOT, "..", "public-customer"),
  },
  rider: {
    dist: join(ROOT, "..", "client-dist-rider"),
    publicDir: join(ROOT, "..", "public-rider"),
  },
  vendor: {
    dist: join(ROOT, "..", "client-dist-vendor"),
    publicDir: join(ROOT, "..", "public-vendor"),
  },
  owner: {
    dist: join(ROOT, "..", "client-dist-owner"),
    publicDir: join(ROOT, "..", "public-owner"),
  },
};
const PORT = Number(process.env.PORT ?? 3000);

const CONTENT_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".txt": "text/plain; charset=utf-8",
  // New-order bell sound (Chime Rush mp3, 2026-12-28).
  ".mp3": "audio/mpeg",
};

// Sirf Owner kar sakta hai — baqi sab public hain (order karna, track
// karna, rider register karna) ya auth endpoints khud hain.
const OWNER_ONLY_ACTIONS = new Set([
  "addRestaurant",
  // setRestaurantOpen yahan nahi: vendor bhi token/PIN se apna
  // restaurant Open/Closed karta hai — neeche special gate hai.
  "deleteRestaurant",
  "setOrderStatus",
  "assignRider",
  // Return proof + dispatch faisla sirf Owner.
  "ownerConfirmReturn",
  "ownerDispatchRequests",
  "ownerDispatchResolve",
  "addMenuItem",
  "setMenuItemAvailable",
  "deleteMenuItem",
  // Menu food photos: owner photo actions sirf Owner (vendor apni
  // photo vendorSetMenuItemPhoto + PIN se lagata hai).
  "setMenuItemPhoto",
  "setRestaurantPhoto",
  "setItemOptions",
  "setRiderStatus",
  "applyBusinessSettings",
  "listOrders",
  "listRiders",
  "listSettlements",
  "confirmSettlement",
  // Vendor PIN sirf Owner set kar sakta hai (vendor khud nahi).
  "setVendorPin",
  // Rider login PIN codes + password reset sirf Owner.
  "ownerRiderLogins",
  "ownerRestaurantPhones",
  "resetRiderPassword",
  // Payment ledger: sirf Owner payment dekh/record kar sakta hai aur
  // commission set kar sakta hai. Vendor apna hisaab vendorPayments
  // (token auth) se dekhta hai.
  "ownerPayments",
  "recordPayment",
  "setCommission",
  // Discount % + delivery time sirf Owner (vendor apna token se set karta hai).
  "setRestaurantOffer",
]);

type ActionDef = {
  request: { safeParse: (v: unknown) => { success: boolean; data?: unknown; error?: { issues: unknown[] } } };
  response: { safeParse: (v: unknown) => { success: boolean; data?: unknown } };
  handler: (ctx: unknown, args: never) => Promise<unknown>;
};

const actionDefs = Actions as unknown as Record<string, ActionDef>;

// Handler ki apni galti (jaise "Restaurant nahi mila.") client ko dikhani
// hai; crash/stack wali galtiyan chhupani hain.
function isOwnMessage(text: string): boolean {
  if (text.length === 0 || text.length > 500 || text.includes("\n")) return false;
  return !/^[A-Za-z]*(?:Error|Exception)\b|^invalid args\b|^Failed query\b|^\s*[{[]|\bat \S+:\d+:\d+/.test(text);
}

function jsonResponse(body: unknown, status = 200, extraHeaders?: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", ...(extraHeaders ?? {}) },
  });
}

async function serveFile(filePath: string): Promise<Response | null> {
  const file = Bun.file(filePath);
  if (!(await file.exists())) return null;
  const type = CONTENT_TYPES[extname(filePath)] ?? "application/octet-stream";
  return new Response(file, { headers: { "content-type": type } });
}

function safeJoin(root: string, urlPath: string): string | null {
  const decoded = decodeURIComponent(urlPath);
  const resolved = normalize(join(root, decoded));
  if (!resolved.startsWith(root)) return null;
  return resolved;
}

const { db, kind, close } = await openDb();
console.log(`[speedy-bites] db: ${kind} | OWNER_PIN ${isPinConfigured() ? "set hai" : "SET NAHI HAI — Owner band rahe ga"}`);

const ctx = {
  db: () => db as AppDb,
  invalidateQueries: () => {},
};

async function handleActions(req: Request): Promise<Response> {
  if (req.method !== "POST") {
    return jsonResponse({ error: "Method not allowed" }, 405);
  }
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonResponse({ error: "Invalid JSON" }, 400);
  }
  if (typeof body !== "object" || body === null) {
    return jsonResponse({ error: "Invalid request" }, 400);
  }
  const { action, args } = body as { action?: unknown; args?: unknown };
  if (typeof action !== "string" || action.length === 0) {
    return jsonResponse({ error: "Missing action" }, 400);
  }
  const clientIp =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    req.headers.get("x-real-ip") ??
    "unknown";

  // --- Owner auth endpoints (HTTP layer par intercept) ---
  if (action === "verifyOwnerPin") {
    if (!pinAttemptAllowed(clientIp)) {
      return jsonResponse({ error: "Bohat zyada ghalat koshishein. 5 minute baad try karein." }, 429, {
        "retry-after": "300",
      });
    }
    const parsed = actionDefs.verifyOwnerPin.request.safeParse(args ?? {});
    if (!parsed.success) {
      return jsonResponse({ error: `invalid args: ${JSON.stringify(parsed.error?.issues ?? [])}` }, 400);
    }
    if (!isPinConfigured()) {
      return jsonResponse({ error: "Owner PIN is not set." }, 400);
    }
    const pin = (parsed.data as { pin: string }).pin;
    if (!checkPin(pin)) {
      recordPinFailure(clientIp);
      return jsonResponse({ data: { ok: false } });
    }
    recordPinSuccess(clientIp);
    const token = issueOwnerToken();
    return jsonResponse({ data: { ok: true } }, 200, {
      "set-cookie": ownerCookieHeader(token),
    });
  }
  if (action === "ownerStatus") {
    const token = parseOwnerToken(req.headers.get("cookie"));
    return jsonResponse({ data: { authenticated: isOwnerToken(token) } });
  }

  // --- Owner gate ---
  if (OWNER_ONLY_ACTIONS.has(action)) {
    const token = parseOwnerToken(req.headers.get("cookie"));
    if (!isOwnerToken(token)) {
      return jsonResponse({ error: "Owner PIN is required." }, 403);
    }
  }
  // setRestaurantOpen: Owner cookie YA vendor pin/token (action khud
  // requireVendor se verify karta hai). Dono na hon to 403 — koi ajnabi
  // kisi ka restaurant band nahi kar sakta.
  if (action === "setRestaurantOpen") {
    const token = parseOwnerToken(req.headers.get("cookie"));
    const a = (args ?? {}) as { pin?: unknown; token?: unknown };
    const hasVendorAuth =
      (typeof a.pin === "string" && a.pin.length > 0) ||
      (typeof a.token === "string" && a.token.length > 0);
    if (!isOwnerToken(token) && !hasVendorAuth) {
      return jsonResponse({ error: "Owner PIN is required." }, 403);
    }
  }

  // --- Generic action dispatch ---
  const def = actionDefs[action];
  if (!def) {
    return jsonResponse({ error: `Unknown action: ${action}` }, 404);
  }
  const parsed = def.request.safeParse(args ?? {});
  if (!parsed.success) {
    return jsonResponse(
      { error: `invalid args: ${JSON.stringify(parsed.error?.issues ?? [])}` },
      400,
    );
  }
  let result: unknown;
  try {
    result = await def.handler(ctx, parsed.data as never);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error(`[actions] ${action} failed:`, err);
    if (isOwnMessage(message)) {
      return jsonResponse({ error: message }, 400);
    }
    return jsonResponse({ error: "Something went wrong. Please try again." }, 500);
  }
  const checked = def.response.safeParse(result);
  if (!checked.success) {
    console.error(`[actions] ${action} response validation failed:`, result);
    return jsonResponse({ error: "response validation failed" }, 500);
  }
  return jsonResponse({ data: checked.data });
}

const server = Bun.serve({
  port: PORT,
  async fetch(req) {
    const url = new URL(req.url);
    const path = url.pathname;

    if (path === "/healthz") {
      return jsonResponse({ ok: true, db: kind });
    }
    if (path === "/actions") {
      return handleActions(req);
    }
    // Split-app actions: /customer/actions, /rider/actions, /vendor/actions,
    // /owner/actions — SDK client "./actions" ko document base ke hisaab se
    // resolve karta hai, aur split app ka base /<app>/ (trailing slash) hai,
    // is liye us ki calls yahan aati hain, root /actions par nahi. Baghair
    // is ke split apps ka data load hi nahi hota (404).
    if (/^\/(customer|rider|vendor|owner)\/actions$/.test(path)) {
      return handleActions(req);
    }
    if (req.method !== "GET" && req.method !== "HEAD") {
      return new Response("Not found", { status: 404 });
    }
    // Bare split-app root (/customer) ko trailing slash par redirect karo:
    // index.html mein assets RELATIVE hain ("./assets/..."), aur browser
    // unhein document URL ke hisaab se resolve karta hai. /customer (baghair
    // slash) par "./assets/x.js" -> /assets/x.js ban jata hai (root bundle
    // nahi milta, SPA fallback HTML de deta hai, JS parse fail -> BILKUL
    // KHAALI safha). /customer/ par wahi "./assets/x.js" -> sahi
    // /customer/assets/x.js banta hai. Is liye canonical URL hamesha
    // trailing slash wali hai (manifest start_url/scope bhi yahi kehte hain).
    const bareApp = /^\/(customer|rider|vendor|owner)$/.exec(path);
    if (bareApp) {
      return Response.redirect(`${url.origin}${path}/${url.search}`, 301);
    }

    // App routes: /customer, /rider, /vendor, /owner (aur un ke andar ki
    // paths). Har app pehle apne public-<app>/ se PWA files (manifest,
    // sw, icons) leta hai, phir apne client-dist-<app>/ se. SPA fallback
    // usi app ka index.html hai — kisi doosri app se kabhi mix nahi hota.
    const appMatch = /^\/(customer|rider|vendor|owner)(?:\/(.*))?$/.exec(path);
    if (appMatch) {
      const app = appMatch[1] as keyof typeof APP_DIRS;
      const rest = `/${appMatch[2] ?? ""}`;
      const { dist, publicDir } = APP_DIRS[app];
      const pubPath = safeJoin(publicDir, rest);
      if (pubPath) {
        const res = await serveFile(pubPath);
        if (res) return res;
      }
      if (rest === "/") {
        const res = await serveFile(join(dist, "index.html"));
        if (res) return res;
      } else {
        const distPath = safeJoin(dist, rest);
        if (distPath) {
          const res = await serveFile(distPath);
          if (res) return res;
        }
      }
      // SPA fallback SIRF extension-less routes ke liye: agar mangi gayi
      // file ka naam extension rakhta hai (.js/.css/.png...) aur file nahi
      // mili to 404 do — index.html NA do. Warna ghalat URL par bhi HTML
      // mil jata hai aur browser use JS/CSS samajh kar chup-chaap fail ho
      // jata hai (yehi blank-page bug tha: /assets/x.js par root index.html
      // aa raha tha).
      if (/\.[a-z0-9]+$/i.test(rest)) {
        return new Response("Not found", { status: 404 });
      }
      const index = await serveFile(join(dist, "index.html"));
      if (index) return index;
      return new Response("Not found", { status: 404 });
    }

    // Root / sirf CHOOSER page hai (chooser.html) — koi app, koi manifest,
    // koi scope nahi. Scope fix (2026-12-03): pehle full app yahin thi
    // (scope /) aur Chrome usi ke andar baaqi apps khol deta tha; ab full
    // app /owner/ par hai. Is liye root par koi PWA file (manifest/sw) ya
    // app asset serve nahi hota — /manifest.webmanifest, /sw.js waghera 404.
    if (path === "/" || path === "" || path === "/index.html") {
      const res = await serveFile(join(ROOT, "..", "chooser.html"));
      if (res) return res;
      return new Response("Not found", { status: 404 });
    }
    return new Response("Not found", { status: 404 });
  },
});

console.log(`[speedy-bites] listening on http://localhost:${server.port} (db: ${kind})`);

process.on("SIGTERM", () => {
  void close().finally(() => process.exit(0));
});
process.on("SIGINT", () => {
  void close().finally(() => process.exit(0));
});
