# syntax=docker/dockerfile:1
# Multi-stage Dockerfile for argus-backend.
# Builds a minimal Bun runtime image targeting linux/amd64 (TrueNAS Scale).

############################
# Stage 1: install deps
############################
FROM oven/bun:1.3-alpine AS deps
WORKDIR /app

# Copy lockfile + package.json for cache efficiency
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile --production

############################
# Stage 2: build (full deps for type-checking + bundling)
############################
FROM oven/bun:1.3-alpine AS build
WORKDIR /app

COPY package.json bun.lock ./
RUN bun install --frozen-lockfile

COPY tsconfig.json ./
COPY src ./src

# Bundle to a single JS file for fast cold-start in the runtime image.
RUN bun build src/index.ts --outdir=dist --target=bun --minify

############################
# Stage 3: runtime
############################
FROM oven/bun:1.3-alpine AS runtime
WORKDIR /app

# Build version, supplied by CI as --build-arg VERSION=0.0.<N>.
# Defaults to "dev" for local builds.
ARG VERSION=dev

# Non-root user
RUN addgroup -S argus && adduser -S argus -G argus

# Copy bundled output and production deps
COPY --from=build --chown=argus:argus /app/dist ./dist
COPY --from=deps --chown=argus:argus /app/node_modules ./node_modules
COPY --chown=argus:argus package.json ./

USER argus

ENV NODE_ENV=production
ENV PORT=4000
ENV ARGUS_VERSION=$VERSION
# Accept TrueNAS self-signed cert. Traffic is still encrypted by Tailscale's
# WireGuard tunnel, and the endpoint is reachable only inside the tailnet.
ENV NODE_TLS_REJECT_UNAUTHORIZED=0

# OCI image labels — surface the version on the registry page too.
LABEL org.opencontainers.image.title="argus-backend"
LABEL org.opencontainers.image.description="Backend service for the Argus TrueNAS monitoring app"
LABEL org.opencontainers.image.source="https://github.com/rafay99-epic/argus-backend"
LABEL org.opencontainers.image.licenses="MIT"
LABEL org.opencontainers.image.version=$VERSION

EXPOSE 4000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD bun -e "fetch('http://localhost:4000/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["bun", "run", "dist/index.js"]
