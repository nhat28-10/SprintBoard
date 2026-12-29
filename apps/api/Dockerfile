FROM node:24.22.3-bookworm-slim@sha256:873f586f3794f52281bd039bf02c048a0be08fde619338f9941bad1eb6b34530 AS base
WORKDIR /app

FROM base AS manifests
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/

FROM manifests AS production-deps
# Swagger lists TypeScript as an optional peer. Keep the compiler out of runtime.
RUN npm ci --workspace apps/api --omit=dev --omit=optional --ignore-scripts --no-audit --no-fund

FROM manifests AS build
RUN npm ci --workspace apps/api --ignore-scripts --no-audit --no-fund
COPY apps/api/nest-cli.json apps/api/tsconfig*.json apps/api/
COPY apps/api/src apps/api/src
RUN npm run build:api && test -f apps/api/dist/main.js \
    && find apps/api/dist -type f ! -name '*.js' -delete

FROM base AS runtime
ENV NODE_ENV=production PORT=3000
COPY --from=production-deps /app/node_modules ./node_modules
COPY --from=production-deps /app/apps/api ./apps/api
COPY --from=build /app/apps/api/dist ./apps/api/dist
WORKDIR /app/apps/api
USER node
EXPOSE 3000
CMD ["node", "dist/main.js"]
