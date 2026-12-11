# syntax=docker/dockerfile:1
#
# Two stages: build with dev dependencies, then copy only what runs into a small runtime image.

# ---- build: compile TypeScript, then drop dev dependencies ----
FROM node:24-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.json tsconfig.build.json ./
COPY src ./src
RUN npm run build && npm prune --omit=dev

# ---- runtime ----
FROM node:24-slim AS runtime
ENV NODE_ENV=production
WORKDIR /app

COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
COPY --chown=node:node package.json ./
# The provided SQLite files ship with the image. They are opened read-only.
COPY --chown=node:node db ./db

# Run as the unprivileged user that the official Node image provides, not root.
USER node
EXPOSE 3000

# Uses Node's built-in fetch, so no curl is needed in the slim image.
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 3000) + '/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

# Exec form, so Node is PID 1 and receives SIGTERM directly for graceful shutdown.
CMD ["node", "dist/server.js"]
