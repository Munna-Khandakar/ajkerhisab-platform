# infrastructure/localdev

Docker Compose for **local development dependencies only**. The apps themselves run on your
machine (`pnpm dev`) for hot reload.

| Service       | Profile | Port (127.0.0.1)       |
| ------------- | ------- | ---------------------- |
| PostgreSQL 18 | default | 5432                   |
| Mailpit       | default | 8025 (UI), 1025 (SMTP) |
| Redis 8       | `cache` | 6379                   |
| Adminer       | `tools` | 8080                   |

```bash
pnpm dev:setup                          # first run (idempotent)
pnpm dev:infra                          # start + wait for health
COMPOSE_PROFILES=cache,tools pnpm dev:infra
pnpm dev:stop | pnpm dev:logs
pnpm dev:reset                          # destructive, asks you to type "reset"
```

- `scripts/` holds the Node.js scripts behind those commands (no dependencies beyond Node).
- `postgres/init/` runs once, when the data volume is first created. It creates `ajkerhisab_test`.
- `.env` (from `.env.example`) holds credentials and ports. It is git-ignored.

See [docs/engineering/LOCAL-DEVELOPMENT.md](../../docs/engineering/LOCAL-DEVELOPMENT.md).
