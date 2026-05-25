# Contributing to argus-backend

Thanks for taking the time to contribute. This document covers how the project is structured, how to set up a development environment, and what to expect when opening a pull request.

---

## Table of contents

- [Code of Conduct](#code-of-conduct)
- [Ways to contribute](#ways-to-contribute)
- [Getting set up](#getting-set-up)
- [Project structure](#project-structure)
- [Quality gates](#quality-gates)
- [Commit conventions](#commit-conventions)
- [Pull requests](#pull-requests)
- [Adding new endpoints](#adding-new-endpoints)
- [Reporting bugs](#reporting-bugs)
- [Asking questions](#asking-questions)

---

## Code of Conduct

Participation in this project is governed by the [Code of Conduct](CODE_OF_CONDUCT.md). By contributing, you agree to abide by it.

---

## Ways to contribute

You don't need to write code to contribute meaningfully:

- Improving the README, troubleshooting tables, or environment variable docs
- Filing well-scoped bug reports with logs and reproduction steps
- Proposing new endpoints (with a use case attached)
- Sharing what you built on top of the API
- Reviewing other people's pull requests

If you want to contribute code, please open an issue first for anything larger than a typo fix. It saves both of us the awkwardness of declining a finished PR for design reasons.

---

## Getting set up

### Requirements

- [Bun](https://bun.sh) 1.3 or later
- A reachable TrueNAS Scale 25.04+ server (for end-to-end testing — most code can be developed without one)
- A TrueNAS API key (TrueNAS UI → top-right user icon → API Keys)

### First-time setup

```bash
git clone https://github.com/rafay99-epic/argus-backend.git
cd argus-backend
bun install

cp env.example .env
# Edit .env with your TRUENAS_HOST and TRUENAS_API_KEY

bun run dev
```

The server listens on `http://localhost:4000`. Edits to anything under `src/` reload automatically.

### Running against a real TrueNAS

If your TrueNAS uses a self-signed certificate (the default), the `dev` script already sets `NODE_TLS_REJECT_UNAUTHORIZED=0`. The traffic is still encrypted by TLS or by Tailscale's WireGuard tunnel if you go through Tailscale; the env var only skips certificate name validation.

If you want to test **without** a real TrueNAS, mock the `truenas.call()` method in `src/truenas/client.ts`. Tests should stub at this seam.

---

## Project structure

```
src/
├── index.ts             # entry point, Hono app boot
├── config/env.ts        # Zod-validated environment
├── truenas/
│   ├── client.ts        # WebSocket JSON-RPC client
│   └── methods.ts       # typed wrappers around client.call(...)
├── routes/              # one file per resource
├── middleware/auth.ts   # optional bearer token gate
├── types/truenas.ts     # TrueNAS API response shapes
└── utils/logger.ts      # structured logger
```

**Rule of thumb:** routes stay thin. Anything more complex than mapping fields belongs in `truenas/methods.ts` or a new helper.

---

## Quality gates

All three of these must pass locally and in CI:

```bash
bun run type-check    # tsc --noEmit, strict mode
bun run lint          # eslint --max-warnings=0
bun run format:check  # prettier --check
bun run validate      # runs all three sequentially
```

The TypeScript config has every strict flag enabled including `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, and `noPropertyAccessFromIndexSignature`. New code should not require disabling these.

If a linter rule is genuinely wrong for the codebase, propose a config change in a separate PR rather than `// eslint-disable`-ing case by case.

---

## Commit conventions

This project uses [Conventional Commits](https://www.conventionalcommits.org/). Format:

```
<type>(<optional scope>): <short summary in imperative mood>

<optional longer body explaining the why, wrapped at ~72 chars>
```

Common types:

| Type       | When to use                          |
| ---------- | ------------------------------------ |
| `feat`     | New endpoint or user-facing behavior |
| `fix`      | Bug fix                              |
| `refactor` | Code change with no behavior change  |
| `docs`     | Documentation only                   |
| `chore`    | Build, tooling, deps                 |
| `ci`       | GitHub Actions, workflow changes     |
| `test`     | Tests only                           |
| `perf`     | Performance improvement              |

Examples:

```
feat(routes): add /apps endpoint listing TrueNAS apps with running counts
fix(truenas): handle empty params array in JSON-RPC requests
docs(readme): clarify port mapping section
chore(deps): bump hono from 4.12 to 4.13
```

The "why" matters more than the "what". The diff already shows what changed.

---

## Pull requests

1. **Fork** the repo and create a feature branch off `main`:
   ```bash
   git checkout -b feat/short-description
   ```
2. **Make focused commits.** One logical change per commit. Avoid mixing refactors with feature work.
3. **Run `bun run validate`** before pushing.
4. **Open the PR** against `main`. Fill in the template — what it does, why, how to test.
5. **CI must pass.** The build workflow runs type-check, lint, format check, and image build on every PR.
6. **Address review feedback** with additional commits (don't force-push during review unless asked).
7. **Squash on merge.** The maintainer may rewrite the commit message to a clean Conventional Commit summary; that's normal.

### What makes a PR easy to merge

- Single concern, small diff
- Clear before/after explanation in the description
- New behavior is reflected in the README or relevant docs
- No unrelated formatting churn
- No new runtime dependencies without a good reason

### What makes a PR slow to merge

- Mixing refactor + feature + style fixes
- Adding new dev tools (linters, formatters, build steps) without discussion
- Reformatting files you didn't otherwise touch
- New endpoints without a corresponding README update

---

## Adding new endpoints

The shortest path is:

1. **Add or extend a type** in `src/types/truenas.ts` for the upstream response shape.
2. **Add a typed wrapper** in `src/truenas/methods.ts`:
   ```ts
   export function getThing(): Promise<ThingInfo> {
     return truenas.call<ThingInfo>('namespace.method');
   }
   ```
3. **Create a route file** in `src/routes/`:

   ```ts
   import { Hono } from 'hono';
   import { requireAuth } from '@/middleware/auth';
   import { getThing } from '@/truenas/methods';

   export const thingRoutes = new Hono();
   thingRoutes.use('*', requireAuth);

   thingRoutes.get('/thing', async (c) => {
     const data = await getThing();
     return c.json({
       /* shape the response */
     });
   });
   ```

4. **Register the route** in `src/index.ts`:
   ```ts
   app.route('/', thingRoutes);
   ```
5. **Document** it in the README's API table.

**Always shape the response on the way out.** Don't pass raw TrueNAS responses through; clients shouldn't depend on the upstream schema.

---

## Reporting bugs

Open a GitHub issue with as much of the following as you have:

- The deployment method (Custom App, docker-compose, local dev)
- The image tag (`:latest` or a specific SHA)
- Container logs around the time of the issue (Apps → argus-backend → Workloads → logs icon)
- The exact request that failed and the response you got
- What you expected to happen instead

Logs and curl output are worth more than screenshots for backend issues.

For security vulnerabilities, **do not** open a public issue — see [SECURITY.md](SECURITY.md).

---

## Asking questions

For usage questions or "is this even possible" discussions, please use [GitHub Discussions](https://github.com/rafay99-epic/argus-backend/discussions) rather than opening issues. Issues should describe a defect or a concrete feature request.

---

Thanks again for contributing.
