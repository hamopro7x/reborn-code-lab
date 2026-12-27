# Dockerfile لنشر المشروع على Fly.io (Node server)
# يستخدم Bun في البناء وNode 22 في التشغيل
FROM oven/bun:1 AS build
WORKDIR /app

COPY package.json bun.lock bunfig.toml ./
# نتجنب تشغيل postinstall أثناء التثبيت لأنه يحتاج ملفات المصدر التي لم تُنسخ بعد
RUN bun install --frozen-lockfile --ignore-scripts

COPY . .

# احذف أي مخرجات قديمة قبل البناء حتى يستحيل دخول حزمة سابقة في الصورة الجديدة.
RUN node scripts/clean-build.mjs

# متغيرات البناء المطلوبة للـ client bundle (تُمرر عبر --build-arg)
ARG VITE_SUPABASE_URL
ARG VITE_SUPABASE_PUBLISHABLE_KEY
ARG VITE_SUPABASE_PROJECT_ID
ENV VITE_SUPABASE_URL=$VITE_SUPABASE_URL \
    VITE_SUPABASE_PUBLISHABLE_KEY=$VITE_SUPABASE_PUBLISHABLE_KEY \
    VITE_SUPABASE_PROJECT_ID=$VITE_SUPABASE_PROJECT_ID \
    NITRO_PRESET=node-server \
    NITRO_OUTPUT_DIR=.output

RUN bun run build:node

FROM node:22-bookworm-slim AS tiktok-worker
WORKDIR /app/worker/tiktok-charger
ENV PLAYWRIGHT_BROWSERS_PATH=/ms-playwright
COPY worker/tiktok-charger/package.json ./
RUN npm install --omit=dev --ignore-scripts --package-lock=false \
    && npx playwright install --with-deps chromium
COPY worker/tiktok-charger/main.mjs worker/tiktok-charger/browser.mjs worker/tiktok-charger/payment.mjs worker/tiktok-charger/selectors.example.json ./

FROM node:22-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production \
    PORT=3000 \
    HOST=0.0.0.0 \
    NITRO_PORT=3000 \
    NITRO_HOST=0.0.0.0 \
    PLAYWRIGHT_BROWSERS_PATH=/ms-playwright

COPY --from=build /app/.output ./.output
COPY --from=build /app/scripts/fly-start.mjs ./scripts/fly-start.mjs
COPY --from=build /app/scripts/bybit-poll.mjs ./scripts/bybit-poll.mjs
COPY --from=tiktok-worker /app/worker/tiktok-charger ./worker/tiktok-charger
COPY --from=tiktok-worker /ms-playwright /ms-playwright
RUN node worker/tiktok-charger/node_modules/playwright/cli.js install-deps chromium \
    && rm -rf /var/lib/apt/lists/*
RUN chown -R node:node /app/worker /ms-playwright

EXPOSE 3000
CMD ["node", "scripts/fly-start.mjs"]
