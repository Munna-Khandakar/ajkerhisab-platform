# Security policy

AjkerHisab handles personal financial data, so we take security reports seriously.

## Reporting a vulnerability

**Please do not open a public issue, discussion or pull request for a security problem.**

Report it privately through GitHub:
[Report a vulnerability](https://github.com/Munna-Khandakar/ajkerhisab-platform/security/advisories/new)
(Security tab → "Report a vulnerability").

Please include:

- what is affected (app, endpoint, package) and the commit or version you tested
- steps to reproduce, or a proof of concept
- the impact you believe it has (for example cross-workspace data access, auth bypass,
  incorrect ledger amounts)

We aim to acknowledge reports within 5 working days and will keep you updated until the issue
is resolved. We are happy to credit you in the advisory unless you prefer to stay anonymous.

## Scope

In scope: the code in this repository: `apps/api`, `apps/web`, `apps/marketing` and the
`packages/*` libraries. Issues we especially care about:

- authentication, session or authorization flaws
- data leaking between workspaces (tenant isolation)
- ledger integrity: unbalanced entries, lost or duplicated financial writes, wrong amounts
- MCP grants that exceed their approved scope
- secrets or personal data written to logs

Out of scope: denial of service through volume, social engineering, findings from automated
scanners without a demonstrated impact, and vulnerabilities in third-party dependencies that
are already publicly known (please report those upstream).

## Testing rules

Test only against a local instance (`pnpm dev:setup && pnpm dev`). Do not test against
`ajkerhisab.com` or any hosted environment, and never access or modify other people's data.

## Supported versions

The project is pre-1.0. Only the latest commit on `main` receives security fixes.

See [docs/architecture/SECURITY.md](docs/architecture/SECURITY.md) for the security
architecture.
