# Speedy Bites — standalone deploy (Bun 1.4)
FROM oven/bun:1.4-slim
WORKDIR /app

# Dependencies pehle (layer cache ke liye)
COPY package.json bun.lock* ./
RUN bun install --frozen-lockfile

# App code + built clients + PWA files
# Split apps (2026-12-03): ek hi service, chaar frontends — /customer,
# /rider, /vendor, /owner — har app ka apna client-dist-* + public-* hai
# (apna manifest + SW, alag installable). Root / sirf chooser page hai
# (chooser.html) — koi app, koi manifest, koi scope nahi.
# NOTE: purani root app (client-dist/ + public/, scope /) 2026-12-03 scope
# fix mein /owner/ par move ho gayi — is liye un ke COPY steps yahan se
# hata diye gaye hain; agar wapas aaye to build fail ho ga ("not found").
COPY server/ ./server/
COPY chooser.html ./chooser.html
COPY client-dist-customer/ ./client-dist-customer/
COPY client-dist-rider/ ./client-dist-rider/
COPY client-dist-vendor/ ./client-dist-vendor/
COPY client-dist-owner/ ./client-dist-owner/
COPY public-customer/ ./public-customer/
COPY public-rider/ ./public-rider/
COPY public-vendor/ ./public-vendor/
COPY public-owner/ ./public-owner/

ENV NODE_ENV=production
EXPOSE 3000
CMD ["bun", "run", "server/server.ts"]
