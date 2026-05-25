# argus-backend

Backend service for [Argus](https://github.com/rafay99-epic/argus) — monitors the Prometheus TrueNAS Scale home server via WebSocket JSON-RPC and exposes a typed REST API to the mobile app.

## Architecture

```
[Argus mobile app]
       │
       │ HTTPS over Tailscale
       ▼
[argus-backend (this service, on TrueNAS)]
       │
       │ WebSocket JSON-RPC 2.0 (localhost or Tailscale)
       ▼
[TrueNAS Scale]
```

The backend holds a single long-lived WebSocket connection to TrueNAS, authenticated with an API key. The mobile app never sees the API key — it talks to this backend over a simple REST interface.

## Tech stack

- **Runtime:** Bun 1.3
- **Framework:** Hono 4
- **Validation:** Zod 4
- **Language:** TypeScript 6, all strict flags enabled
- **Tooling:** ESLint 10 (flat config) + Prettier 3

## Endpoints

| Method | Path              | Description                                                         |
| ------ | ----------------- | ------------------------------------------------------------------- |
| GET    | `/health`         | Liveness probe (always 200 if process up)                           |
| GET    | `/ready`          | Readiness probe (200 only if TrueNAS reachable)                     |
| GET    | `/system`         | Hostname, uptime, CPU, memory, load average                         |
| GET    | `/pools`          | Storage pools with health and capacity                              |
| GET    | `/apps`           | All TrueNAS Scale apps with running state                           |
| GET    | `/metrics/:graph` | Time-series metrics. `graph` ∈ `cpu \| memory \| load \| interface` |

If `ARGUS_API_TOKEN` is set, all routes except `/health` require:

```
Authorization: Bearer <token>
```

## Development

```bash
# Install dependencies
bun install

# Copy and edit env
cp env.example .env
# Then set TRUENAS_HOST and TRUENAS_API_KEY

# Run in dev mode (hot reload)
bun run dev
```

Server listens on `http://localhost:4000`.

## Quality gates

```bash
bun run type-check    # tsc --noEmit
bun run lint          # eslint --max-warnings=0
bun run format:check  # prettier --check
bun run validate      # all three
```

## Deployment to TrueNAS

### Option A: docker-compose via SSH (fastest)

```bash
# On your Mac
docker build --platform linux/amd64 -t argus-backend:latest .
docker save argus-backend:latest | gzip > argus-backend.tar.gz
scp argus-backend.tar.gz prometheus@truenas:/tmp/

# SSH into TrueNAS
ssh prometheus@truenas
gunzip < /tmp/argus-backend.tar.gz | docker load

# Copy docker-compose.yml and .env to the server, then:
cd /path/to/argus-backend
docker compose up -d
```

### Option B: TrueNAS Custom App (web UI)

1. Push the image to a registry (Docker Hub, GHCR)
2. TrueNAS → Apps → Discover Apps → **Custom App**
3. Configure:
   - **Image:** `ghcr.io/rafay99-epic/argus-backend:latest`
   - **Port:** `4000` (host) → `4000` (container)
   - **Environment variables:** as in `env.example`
4. Deploy

## Environment variables

| Var               | Required | Default      | Description                                               |
| ----------------- | -------- | ------------ | --------------------------------------------------------- |
| `TRUENAS_HOST`    | yes      | —            | TrueNAS hostname (e.g. `truenas-scale.tail980cbd.ts.net`) |
| `TRUENAS_API_KEY` | yes      | —            | TrueNAS API key (create in Settings → API Keys)           |
| `TRUENAS_USE_SSL` | no       | `true`       | Use `wss://` (true) or `ws://` (false)                    |
| `PORT`            | no       | `4000`       | HTTP port                                                 |
| `HOST`            | no       | `0.0.0.0`    | HTTP bind address                                         |
| `ARGUS_API_TOKEN` | no       | _empty_      | Optional bearer token clients must send                   |
| `LOG_LEVEL`       | no       | `info`       | `debug \| info \| warn \| error`                          |
| `NODE_ENV`        | no       | `production` | Standard Node env signal                                  |

## How to generate a TrueNAS API key

1. TrueNAS web UI → top-right user icon → **API Keys**
2. **Add** → name it `argus-backend` → Save
3. Copy the key immediately (only shown once)
4. Set it as `TRUENAS_API_KEY` in your `.env` or deployment env

## License

MIT
