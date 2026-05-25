# argus-backend

> Self-hostable backend service that exposes a typed REST API over a TrueNAS Scale server's WebSocket JSON-RPC interface.

Designed to power the [Argus](https://github.com/rafay99-epic/argus) mobile app, but the REST API is generic and can be consumed by anything — dashboards, scripts, Home Assistant, your own monitoring widgets.

[![Build](https://github.com/rafay99-epic/argus-backend/actions/workflows/build.yml/badge.svg)](https://github.com/rafay99-epic/argus-backend/actions/workflows/build.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Container Image](https://img.shields.io/badge/ghcr.io-argus--backend-blue?logo=docker)](https://github.com/rafay99-epic/argus-backend/pkgs/container/argus-backend)

---

## Why this exists

TrueNAS Scale 25.04+ exposes its API as **WebSocket JSON-RPC 2.0** over a self-signed TLS endpoint. That is a poor fit for mobile clients:

- Mobile apps shouldn't hold persistent WebSocket connections; battery and reliability cost
- The TrueNAS API key shouldn't live on a phone
- Each app would need to implement JSON-RPC plumbing, request id tracking, reconnects, etc.

`argus-backend` solves this in the standard way: a tiny long-lived service sits in front of TrueNAS, holds one authenticated WebSocket connection, and exposes a clean REST API to anything that wants to read server state.

```
┌─────────────────┐   HTTPS over Tailscale   ┌──────────────────┐   WebSocket JSON-RPC   ┌────────────────┐
│  Argus mobile   │ ───────────────────────► │  argus-backend   │ ─────────────────────► │ TrueNAS Scale  │
│  (or anything)  │   GET /system, /pools…   │  (this service)  │   single auth'd conn   │  25.04+ API    │
└─────────────────┘                          └──────────────────┘                        └────────────────┘
```

Designed to be hosted on the same TrueNAS box it monitors. That sounds backwards but is correct for personal use: if the server is down, the API failing IS the signal.

---

## REST API

All routes return JSON. If `ARGUS_API_TOKEN` is set, every route except `/health` requires:

```
Authorization: Bearer <token>
```

| Method | Path              | Description                                                       |
| ------ | ----------------- | ----------------------------------------------------------------- |
| `GET`  | `/health`         | Liveness — 200 if the process is up                               |
| `GET`  | `/ready`          | Readiness — 200 only if the TrueNAS WebSocket is connected        |
| `GET`  | `/system`         | Hostname, version, uptime, CPU model, cores, load average, memory |
| `GET`  | `/pools`          | All ZFS pools with health, capacity, scan state, usage percent    |
| `GET`  | `/apps`           | Installed TrueNAS Scale apps and running counts                   |
| `GET`  | `/metrics/:graph` | Time-series — `graph` ∈ `cpu \| memory \| load \| interface`      |

### Example response — `/system`

```json
{
  "hostname": "truenas",
  "version": "25.10.3",
  "uptime_seconds": 2065324,
  "uptime_human": "23 days, 21:42:04",
  "cpu": {
    "model": "Intel(R) Core(TM) i7-8565U CPU @ 1.80GHz",
    "cores": 8,
    "physical_cores": 4,
    "load_average": [0.6, 0.21, 0.13]
  },
  "memory": { "total_bytes": 16626667520 },
  "timezone": "Asia/Karachi"
}
```

---

## Deploy as a published image (recommended)

The image is built by CI on every push to `main` and published to GitHub Container Registry under three tags:

| Tag                       | Meaning                                                                 | When to use                                               |
| ------------------------- | ----------------------------------------------------------------------- | --------------------------------------------------------- |
| `:0.0.N` (e.g. `:0.0.13`) | Immutable, one tag per commit. `N` is the total commit count on `main`. | Production. Pin to a known version, get explicit updates. |
| `:latest`                 | Floating, always points at the newest `:0.0.N`.                         | Development / convenience.                                |
| `:sha-abcdef1`            | Immutable, one tag per commit SHA.                                      | Forensics / rollback by commit.                           |

The version is also baked into the running image at build time and surfaced via:

- The `version` field in `GET /health` response
- The `version` key in the startup log line
- The `org.opencontainers.image.version` label on the image

```
ghcr.io/rafay99-epic/argus-backend:latest      # newest
ghcr.io/rafay99-epic/argus-backend:0.0.13      # specific version
```

It is `linux/amd64`, multi-stage built from `oven/bun:1.3-alpine`, ~70 MB.

### Updating an existing deployment

The cleanest update path uses versioned tags, not `:latest`:

1. Check the latest version on the [package page](https://github.com/rafay99-epic/argus-backend/pkgs/container/argus-backend) — e.g. `0.0.42`
2. **TrueNAS Custom App:** Edit the app → Image Configuration → **Image Tag** → change from the old version to the new one → Save. TrueNAS pulls the new tag and recreates the container.
3. **docker-compose:** edit `compose.yml` (or your `.env`) to pin the new tag, then `docker compose pull && docker compose up -d`.
4. Verify with `curl http://<host>:<port>/health` — the response includes the version that's actually running.

If you stay on `:latest`, force a re-pull by stopping and starting the app (TrueNAS) or `docker compose pull && up -d --force-recreate` (compose). With Pull Policy `Always` set in TrueNAS, a restart is enough.

### Option 1 — TrueNAS Scale Custom App (production)

1. **Get a TrueNAS API key**
   - TrueNAS Web UI → top-right user icon → **API Keys** → **Add**
   - Name it `argus-backend`, save, **copy the key immediately** (only shown once)

2. **Open the Apps catalog → "Custom App"**
   - TrueNAS Web UI → **Apps** → **Discover Apps** → **Custom App** (top right)

3. **Fill in the install form:**

   | Section                         | Field                                   | Value                                          |
   | ------------------------------- | --------------------------------------- | ---------------------------------------------- |
   | Application Name                | Application Name                        | `argus-backend`                                |
   | Image Configuration             | Image repository                        | `ghcr.io/rafay99-epic/argus-backend`           |
   | Image Configuration             | Image Tag                               | `latest`                                       |
   | Image Configuration             | Pull Policy                             | `Always`                                       |
   | Container Environment Variables | (see [Environment](#environment) below) |                                                |
   | Network Configuration → Ports   | Host Port                               | `30050` (or any free port)                     |
   | Network Configuration → Ports   | Container Port                          | `4000`                                         |
   | Network Configuration → Ports   | Port Bind Mode                          | `Publish port on the host for external access` |
   | Network Configuration → Ports   | Protocol                                | `TCP`                                          |
   | Container Configuration         | Restart Policy                          | `unless-stopped`                               |

4. **Click Install.** The image is pulled, the container starts, and the backend is reachable at:

   ```
   http://<truenas-host>:30050
   ```

### Option 2 — docker-compose (any Docker host)

Create a `compose.yml`:

```yaml
services:
  argus-backend:
    image: ghcr.io/rafay99-epic/argus-backend:latest
    restart: unless-stopped
    ports:
      - '30050:4000'
    environment:
      TRUENAS_HOST: 192.168.1.10 # your TrueNAS IP or hostname
      TRUENAS_API_KEY: ${TRUENAS_API_KEY} # from a .env file
      TRUENAS_USE_SSL: 'true'
      # ARGUS_API_TOKEN: change-me-to-a-secret  # optional, gates /system etc.
```

Then:

```bash
echo "TRUENAS_API_KEY=1-xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx" > .env
docker compose up -d
docker compose logs -f
```

---

## Getting the backend URL

The URL the mobile app (or any client) should use is:

```
http://<host>:<Host Port>
```

Where:

- `<host>` is whatever address the TrueNAS box is reachable on — the **Tailscale hostname** if you use Tailscale (recommended for remote access), the LAN IP otherwise.
- `<Host Port>` is what you set in the **Ports** section of the Custom App (or the left side of the `ports:` mapping in compose).

**Example (Tailscale):**

```
http://truenas-scale.tail980cbd.ts.net:30050
```

**Verify it works** from any device with access:

```bash
curl http://<host>:<port>/health
# {"status":"ok","service":"argus-backend","timestamp":"..."}

curl http://<host>:<port>/system
# full TrueNAS info
```

If `/health` returns 200 but `/ready` returns 503, the backend is up but cannot reach TrueNAS — usually a wrong `TRUENAS_API_KEY` or `TRUENAS_HOST`.

---

## Environment

| Variable               | Required | Default      | Description                                                                                               |
| ---------------------- | -------- | ------------ | --------------------------------------------------------------------------------------------------------- |
| `TRUENAS_HOST`         | yes      | —            | TrueNAS host (`192.168.x.x`, `truenas.local`, or Tailscale hostname)                                      |
| `TRUENAS_API_KEY`      | yes      | —            | TrueNAS API key — Settings → API Keys → Add                                                               |
| `TRUENAS_USE_SSL`      | no       | `true`       | `true` = `wss://`, `false` = `ws://`                                                                      |
| `PORT`                 | no       | `4000`       | HTTP port (inside the container)                                                                          |
| `HOST`                 | no       | `0.0.0.0`    | Bind address                                                                                              |
| `ARGUS_API_TOKEN`      | no       | _empty_      | Optional bearer token — when set, all routes except `/health` require it. Must be at least 16 characters. |
| `CORS_ORIGIN`          | no       | `*`          | Allowed CORS origins. Comma-separated, or `*` for any.                                                    |
| `TRUST_PROXY`          | no       | `false`      | Trust `X-Forwarded-For` / `X-Real-IP` for client IP. Only enable behind a reverse proxy.                  |
| `RATE_LIMIT_WINDOW_MS` | no       | `60000`      | Rate limit window in milliseconds.                                                                        |
| `RATE_LIMIT_MAX`       | no       | `60`         | Max requests per window per client IP.                                                                    |
| `REQUEST_TIMEOUT_MS`   | no       | `30000`      | Per-request timeout before returning 504.                                                                 |
| `LOG_LEVEL`            | no       | `info`       | `debug \| info \| warn \| error`                                                                          |
| `NODE_ENV`             | no       | `production` | Standard Node env signal                                                                                  |

`NODE_TLS_REJECT_UNAUTHORIZED=0` is set in the published image to accept TrueNAS's self-signed certificate. This is intentional and only safe because the backend talks to TrueNAS over a private network (LAN or Tailscale); the public-facing surface is the REST API, which can be gated with `ARGUS_API_TOKEN`.

---

## Local development

```bash
# 1. Clone and install
git clone https://github.com/rafay99-epic/argus-backend.git
cd argus-backend
bun install

# 2. Configure
cp env.example .env
# Edit .env: set TRUENAS_HOST and TRUENAS_API_KEY

# 3. Run
bun run dev          # hot reload on src/ changes
# server listens on http://localhost:4000
```

### Quality gates

All three must pass before a commit:

```bash
bun run type-check    # tsc --noEmit, strict mode
bun run lint          # eslint --max-warnings=0
bun run format:check  # prettier --check
bun run validate      # runs all three
```

### Tech stack

- **Runtime:** Bun 1.3 (native TypeScript, no transpile step)
- **Framework:** Hono 4 (small, fast, portable)
- **Validation:** Zod 4
- **Language:** TypeScript 6 with every strict flag enabled
- **Tooling:** ESLint 10 flat config, Prettier 3

### Project layout

```
src/
├── index.ts             # entry point, Hono app boot
├── config/
│   └── env.ts           # Zod-validated env
├── truenas/
│   ├── client.ts        # WebSocket JSON-RPC client (reconnect, heartbeat)
│   └── methods.ts       # typed wrappers (getSystemInfo, getPools, …)
├── routes/
│   ├── health.ts        # /health, /ready
│   ├── system.ts        # /system
│   ├── pools.ts         # /pools
│   ├── apps.ts          # /apps
│   └── metrics.ts       # /metrics/:graph
├── middleware/
│   └── auth.ts          # bearer token (optional)
├── types/
│   └── truenas.ts       # TrueNAS API response shapes
└── utils/
    └── logger.ts        # structured logger
```

---

## Troubleshooting

| Symptom                                   | Cause                                                                              | Fix                                                                                 |
| ----------------------------------------- | ---------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| TrueNAS shows app **"Deploying"** forever | Healthcheck failing inside container                                               | Already fixed in `:latest`; pull again with **Pull Policy = Always**                |
| `/health` works, `/ready` returns 503     | Backend can't reach TrueNAS                                                        | Check `TRUENAS_HOST`, `TRUENAS_API_KEY`, and that `TRUENAS_USE_SSL` matches reality |
| `connection refused` from outside         | Port mapping not set in TrueNAS                                                    | Network Configuration → Ports → add `Host Port → Container Port 4000`               |
| `TLS handshake failed` in logs            | Trying `wss://` but cert is self-signed AND `NODE_TLS_REJECT_UNAUTHORIZED` not set | Set the env var, or use `TRUENAS_USE_SSL=false` if TrueNAS allows plain HTTP        |
| `API key rejected`                        | Wrong key, or key was deleted in TrueNAS                                           | Generate a new one, update the env                                                  |

For container logs from the TrueNAS UI: Apps → click `argus-backend` → Workloads → click the logs icon next to the container row.

---

## Security model

The defaults assume the typical deployment: backend runs on the same TrueNAS it monitors, reachable only via a private network (LAN or Tailscale).

In that setup:

- Anything on the same network can reach the API (until you set `ARGUS_API_TOKEN`)
- The TrueNAS API key lives only inside the container, never on the mobile client
- Bearer token comparison is constant-time to avoid timing leaks
- Standard security headers (`secureHeaders` middleware) are set on every response
- In `NODE_ENV=production`, internal error messages are not echoed to clients

If you expose the API beyond a private network, you must:

1. Set `ARGUS_API_TOKEN` to a strong random secret (≥ 32 chars, `openssl rand -hex 32`)
2. Tighten `CORS_ORIGIN` to your specific frontend origin(s)
3. Terminate TLS at a reverse proxy in front of the backend
4. Consider adding rate limiting at the proxy layer

See [SECURITY.md](SECURITY.md) for the threat model, hardening checklist, and responsible disclosure process.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for development setup, code style, commit conventions, and PR process.

For security vulnerabilities, **do not** open a public issue — see [SECURITY.md](SECURITY.md) for the private disclosure process.

By participating, you agree to abide by the [Code of Conduct](CODE_OF_CONDUCT.md).

---

## License

[MIT](LICENSE) — do whatever you want, no warranty.
