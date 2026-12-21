# Contributing to AjkerHisab

Thanks for your interest! AjkerHisab is in early development, so the product direction and
architecture are still settling. Bug reports, questions and small fixes are very welcome.
For anything larger, **open an issue first** so we can agree on the approach before you spend
time on it.

Security problems: do not open an issue; follow [SECURITY.md](SECURITY.md).

## Getting started

Requires Node.js 26 (`nvm use`), pnpm 12.30.1 and Docker.

```bash
pnpm install
pnpm dev:setup
pnpm dev
```

See [LOCAL-DEVELOPMENT.md](docs/engineering/LOCAL-DEVELOPMENT.md) for details.

## Ground rules

The project conventions live in [AGENTS.md](AGENTS.md); they apply to humans and coding agents
alike. The most important ones:

- **Money is exact.** Amounts are `bigint` minor units (poisha), never floating point. Every
  division states its rounding mode.
- **The ledger is append-only.** Balanced journal entries, atomic writes, corrections by
  reversal; never silent edits or deletes.
- **Authorization happens on the server.** Every workspace route checks identity, membership,
  permission and feature availability. New data endpoints need a cross-workspace leakage test.
- **Tax rules must cite official sources.** Never invent slabs or rates.
- Validate external input with Zod schemas from `@ajkerhisab/contracts`.
- UI follows `docs/engineering/DESIGN-SYSTEM.md`: tokens from `@ajkerhisab/ui`, light and dark
  themes, responsive, keyboard-accessible, English and Bangla.

## Pull requests

- Keep each pull request small and focused on one change.
- Use [Conventional Commits](https://www.conventionalcommits.org/) (`feat:`, `fix:`, `docs:` …).
- Add or update tests: unit tests, plus integration tests for DB, authorization and ledger
  changes, and e2e tests for critical user journeys.
- Update the docs your change affects (`FEATURE-MATRIX.md`, `PROGRESS.md`, ADRs).
- Before opening the PR, run:

  ```bash
  pnpm lint && pnpm typecheck && pnpm test && pnpm build
  pnpm test:integration   # if you touched the API or database (needs pnpm dev:infra)
  ```

- Do not commit secrets or real personal or financial data. All sample data must be fictional.

## Sign-off (DCO)

Every commit must be signed off under the
[Developer Certificate of Origin](https://developercertificate.org/), certifying that you
wrote the change or have the right to submit it under the project's license:

```bash
git commit -s -m "fix: ..."
```

## License

By contributing, you agree that your contributions are licensed under the
[GNU AGPL-3.0](LICENSE), the license of this project.
