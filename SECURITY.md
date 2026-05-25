# Security Policy

## Supported versions

This project is in active development. Only the latest published image (`ghcr.io/rafay99-epic/argus-backend:latest`) and the current `main` branch receive security fixes. There are no LTS branches.

| Version                       | Supported                                                       |
| ----------------------------- | --------------------------------------------------------------- |
| `:latest` (built from `main`) | yes                                                             |
| Specific `:sha-xxx` tags      | best effort — fixes will land on `main`, pull the new `:latest` |
| Forks / modified images       | no                                                              |

---

## Reporting a vulnerability

**Do not open a public GitHub issue for security problems.**

Please report vulnerabilities privately via one of:

1. **GitHub private advisory** (preferred):
   [Report a vulnerability](https://github.com/rafay99-epic/argus-backend/security/advisories/new)
2. **Email:** `99marafay@gmail.com` with the subject `[security] argus-backend: <short title>`

Include:

- A clear description of the vulnerability and its impact
- Steps to reproduce — request payloads, environment variables, container logs
- The image tag or commit SHA the issue was observed on
- Any proof-of-concept code or scripts (please don't attach malware)
- Whether you'd like to be credited in the advisory (we default to crediting you)

You can expect:

- An acknowledgement within **72 hours**
- An initial assessment within **7 days**
- A fix or mitigation plan within **30 days** for high-severity issues
- A coordinated disclosure once a fix is published

---

## Threat model and scope

This service is designed to run on a **trusted network** (LAN or a private mesh VPN such as Tailscale), in front of a TrueNAS instance the operator already controls.

### In scope

- Authentication bypass on protected endpoints when `ARGUS_API_TOKEN` is set
- Container privilege escalation
- Injection vulnerabilities in route handlers
- Improper handling of TrueNAS API responses leading to crashes or information disclosure
- Dependency vulnerabilities affecting the published image
- CI/CD supply chain issues (e.g. workflow misconfigurations)

### Explicitly out of scope

- **Exposing this service directly to the public internet.** It is not designed for that. Run it behind a private network or a reverse proxy with proper auth if you need internet exposure.
- **Self-signed certificate warnings** from the TrueNAS endpoint. The service intentionally accepts these because it talks to a private endpoint over a tunnel. Set up a real certificate on your TrueNAS if you want strict TLS.
- **TrueNAS itself.** Vulnerabilities in TrueNAS should be reported to [iXsystems](https://www.truenas.com/security/).
- **API key leakage caused by the operator** (committing `.env`, sharing screenshots with the key visible, etc.).
- **Denial of service from clients with valid bearer tokens.** Rate limiting is not implemented and not currently a goal — this is a personal-use tool. Add a reverse proxy if you need rate limits.

---

## Hardening recommendations for operators

If you are running this in any environment beyond a single-user home lab, please:

1. **Set `ARGUS_API_TOKEN`** to a 32+ character random secret (e.g. `openssl rand -hex 32`). Without it, anyone on your network can read the API.
2. **Place the service inside a private network** — Tailscale, WireGuard, or LAN-only. Do not port-forward it to the public internet.
3. **Use a dedicated TrueNAS API key** with the minimum necessary privileges, not your admin user's key.
4. **Rotate the API key** periodically — generate a new one in TrueNAS, redeploy with the new value, delete the old one.
5. **Pin to a specific image SHA** in production instead of `:latest`, so updates are explicit and reviewed.
6. **Monitor container logs** for repeated `Authentication failed` or `Connection lost` events.

---

## Known design trade-offs

These are not vulnerabilities, but operators should be aware:

- The container runs with `NODE_TLS_REJECT_UNAUTHORIZED=0` so it accepts self-signed certs from TrueNAS. This is deliberate (see [README](README.md#environment)) and only safe when the backend talks to TrueNAS over a private network.
- The TrueNAS API key is stored as a plain environment variable inside the container. Anyone with shell access to the container or the host can read it. Limit who has SSH / Docker socket access to your TrueNAS box accordingly.
- There is no audit log of API requests beyond standard HTTP request logs. If you need an audit trail, run this behind a reverse proxy that does the logging.
