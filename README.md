# Speedy Bites — Standalone Deploy (Render + Neon, FREE)

Speedy Bites ko Muse se bahar public hosting par chalane ka package.
**Rs 0, no card** — Render free web service + Neon free Postgres.

## Is package mein kya hai

| Cheez | File |
|---|---|
| Standalone server (Bun) — static client + `POST /actions` | `server/server.ts` |
| Actions (artifact source se synced — SDK shim ke saath) | `server/actions.ts` |
| Postgres schema (SQLite schema ka 1:1 port) | `server/schema.ts` |
| DB layer: Neon Postgres ya embedded PGlite (local test) | `server/db.ts` |
| Owner PIN auth (cookie token + rate limit) | `server/owner-auth.ts` |
| Built client (PWA fix + PIN gate ke saath) | `client-dist/` |
| PWA files: asal manifest + service worker + icons | `public/` |
| Render Blueprint + Docker | `render.yaml`, `Dockerfile` |
| Tools: client build, actions sync, e2e test | `tools/` |

## Kaise chalta hai

Client sirf `POST /actions {action, args}` karta hai — wahi contract jo
Muse SDK client istemal karta hai. Server actions ko validate karta hai
(zod), chalata hai, aur `{data}` / `{error}` wapas karta hai.

Owner PIN: `OWNER_PIN` env var se. PIN milne par server HttpOnly cookie
(`sb_owner`, 7 din) lagata hai; Owner wali actions (restaurant/menu/rider
approve/orders dekhna) sirf us cookie ke saath chalti hain. 5 ghalat PIN ke
baad 5 minute lock.

## Local test (is VM par)

```bash
cd deploy
bun install
bun run dev          # PG_LITE=1, OWNER_PIN=1234, http://localhost:3000
bash tools/e2e-test.sh http://localhost:3000
```

`bun run dev` embedded PGlite database istemal karta hai (asal Postgres
engine, koi server install nahi chahiye). Test data `/tmp` jaisi jagah par
nahi — `PG_LITE_DIR` se data dir tay hoti hai (default in-memory-ish
project-local `./data/pglite` — gitignored).

Client dobara build karna ho (artifact source badalne ke baad):

```bash
bun tools/build-client-owner.mjs   # owner app (/owner/) — food-delivery-app dir se
bun tools/build-client-app.mjs customer  # /customer/
bun tools/build-client-app.mjs rider     # /rider/
bun tools/build-client-app.mjs vendor    # /vendor/
bun tools/sync-actions.mjs   # actions.ts dobara sync karein
```

## Chaar apps + scopes (2026-12-03)

EK service, chaar frontends — har app ka apna manifest + service worker +
scope hai, aur scopes **disjoint** hain (koi overlap nahi), taake Chrome
kisi aik installed app ke andar doosri ka link na khole:

| App | Route | Scope | Manifest |
|---|---|---|---|
| Customer | /customer/ | /customer/ | /customer/manifest-customer.webmanifest |
| Rider | /rider/ | /rider/ | /rider/manifest-rider.webmanifest |
| Vendor | /vendor/ | /vendor/ | /vendor/manifest-vendor.webmanifest |
| Owner (full app: Order + Mera Order + Rider + Owner tabs) | /owner/ | /owner/ | /owner/manifest-owner.webmanifest |

Root `/` sirf aik halka chooser page hai (chooser.html) — koi app, koi
manifest, koi scope nahi. **Purani single app (root `/`, scope `/`) phone
se UNINSTALL karni hogi** — warna us ki installed scope `/` ab bhi
/customer waghera ke links capture kar le gi.

## Deploy (Render + Neon)

1. **GitHub repo banayein** (Amir ke account se) aur is `deploy/` folder ka
   content push karein (root mein `render.yaml` + `Dockerfile` hon).
2. **Neon** (neon.tech) par free Postgres project banayein → connection
   string copy karein (pooled, `sslmode=require`).
3. **Render** (render.com) par account → New → Blueprint → repo connect
   karein → `DATABASE_URL` (Neon string) aur `OWNER_PIN` (Amir khud chune)
   set karein → deploy.
4. URL mile ga: `https://speedy-bites.onrender.com` (naam Render par tay hota
   hai). Pehli baar Owner tab se PIN daal kar pehla restaurant add karein.
5. **UptimeRobot** (uptimerobot.com, free): har 10 minute mein
   `https://<app>/healthz` ping karein — warna Render 15 minute idle ke baad
   so jata hai aur pehli load ~30–60 sec leti hai.

## Cost / limits (Dec 2026, free tiers)

- Render free: 750 instance-hours/mo, 512 MB RAM, 15 min idle ke baad sleep.
- Neon free: 1 GB storage, 100 CU-hours/mo, 5 min idle ke baad scale-to-zero
  (pehli query ~1 sec). Kabhi expire nahi hota.
- Dono ke liye **koi card nahi chahiye**.

## Kya nahi hai / hadood

- Database abhi **empty** shuru hoti hai (artifact mein bhi 0 rows thin) —
  pehla restaurant Owner tab se add karna pare ga.
- Owner PIN simple gate hai (test ke liye kaafi) — bank-grade auth nahi.
- Render free sota hai — UptimeRobot ping zaroori hai warna pehli load slow.
- Client bundle is package mein **built** shamil hai; artifact source badle to
  `build-client-owner.mjs` / `build-client-app.mjs` + `sync-actions.mjs` dobara chalani hain.
- Muse wala data (app.db) is deploy mein carry nahi hota — dono alag
  databases hain.
