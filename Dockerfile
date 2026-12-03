# Speedy Bites — standalone deploy (Bun 1.4)
FROM oven/bun:1.4-slim
WORKDIR /app

# Dependencies pehle (layer cache ke liye)
COPY package.json bun.lock* ./
RUN bun install --frozen-lockfile

# App code + built client + PWA files
COPY server/ ./server/
COPY client-dist/ ./client-dist/
COPY public/ ./public/
# Split apps (2026-12-03): ek hi service, teen frontends.
COPY client-dist-customer/ ./client-dist-customer/
COPY client-dist-rider/ ./client-dist-rider/
COPY client-dist-vendor/ ./client-dist-vendor/
COPY public-customer/ ./public-customer/
COPY public-rider/ ./public-rider/
COPY public-vendor/ ./public-vendor/

ENV NODE_ENV=production
EXPOSE 3000
CMD ["bun", "run", "server/server.ts"]
