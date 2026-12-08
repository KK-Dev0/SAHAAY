# Multi-stage production container for Google Cloud Run / standard Node hosting
# Builds Vite client (dist/client) + Express TypeScript server (dist/server),
# installs production-only runtime dependencies, and runs as non-root user `node`.

FROM node:24-slim AS builder
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY tsconfig.json tsconfig.server.json vite.config.ts index.html ./
COPY src ./src

RUN npm run build

FROM node:24-slim AS runtime
WORKDIR /app

ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=8080

COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY --from=builder --chown=node:node /app/dist ./dist

USER node

EXPOSE 8080

CMD ["node", "dist/server/index.js"]
