# Self-hosting option (any VPS / container platform). Production runs on Vercel;
# this image runs the same app with the same env vars.
#
#   docker build -t recruitment-agent .
#   docker run -p 3000:3000 --env-file .env.production recruitment-agent
#
# Required env at runtime: DATABASE_URL, ANTHROPIC_API_KEY, SESSION_SECRET
# (optional: ANTHROPIC_MODEL, DAILY_BUDGET_USD, RATE_PER_MINUTE, AGENT_DISABLED).
# Run DB migrations separately: npx prisma migrate deploy

FROM node:24-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM node:24-alpine AS build
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# Placeholders only so the build can evaluate config; real values come at runtime.
ENV BUILD_STANDALONE=true \
    NEXT_TELEMETRY_DISABLED=1 \
    DATABASE_URL=postgresql://build:build@localhost:5432/build \
    ANTHROPIC_API_KEY=build-placeholder \
    SESSION_SECRET=build-placeholder-build-placeholder-000
RUN npm run build

FROM node:24-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
RUN addgroup -S app && adduser -S app -G app
COPY --from=build --chown=app:app /app/.next/standalone ./
COPY --from=build --chown=app:app /app/.next/static ./.next/static
COPY --from=build --chown=app:app /app/public ./public
USER app
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s CMD wget -qO- http://127.0.0.1:3000/api/health || exit 1
CMD ["node", "server.js"]
