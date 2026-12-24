# 0011: Restricted reviewer password account and synthetic fixture

- **Status:** Accepted (2026-12-24), explicitly approved by the product owner.
- Extends [ADR-0008](0008-better-auth-and-bff.md) with one password-authentication exception.

## Context

OpenAI's plugin review requires independently usable test credentials and fictional data.
AjkerHisab's normal email-link flow depends on the account mailbox. The owner approved a
restricted password login for `demo@ajkerhisab.com` and requested a seeded demo workspace.
An email alias alone does not give reviewers independent access to the mailbox.

## Decision

- Keep Better Auth as the only identity/session implementation. `REVIEWER_LOGIN_ENABLED`
  defaults to false. When enabled, a server-side before hook permits `/sign-in/email` only
  for the fixed `demo@ajkerhisab.com` identity. The library verifies the credential and
  issues a normal HttpOnly session cookie. An after hook removes the session token from
  the JSON response. Other identities cannot use password login, even if a credential row
  accidentally exists. Password sign-up, reset and change endpoints remain closed.
- The sign-in page discovers the optional method from the API and shows a localized reviewer
  form. OAuth handoffs resume through the existing same-origin authorization URL. No auth
  state or user data enters shared caching. Existing disabled Better Auth routes stay disabled.
- Provision at API startup or through a trusted CLI with no HTTP endpoint. Use Better Auth's configured password
  hasher/verifier; store only its hash in the existing credential table. No new dependencies
  or database migration. Operator passwords are supplied securely, never committed or printed.
- Provision only the fixed demo identity. An advisory transaction lock serializes runs. A new
  user, normal personal workspace, hashed credential, AI Connect opt-in, sample financial
  records and completion audit marker commit in one transaction. Reuse normal domain services,
  their validation and balanced journals, with idempotency keys for financial writes. Services
  that open transactions accept an optional caller database/transaction for composition.
- Re-running a completed seed leaves financial history and fixture dates untouched. Refuse
  to take over an existing account without the provisioned completion marker. A failed seed
  rolls back the identity and all fixture data. `--rotate-password` explicitly allows replacing
  the password and revokes sessions and AI grants without changing financial records; it also
  allows the initial creation when the account does not yet exist.
- All usual workspace, permission, feature, consent, scope, rate-limit and audit checks apply.
  Demo access has no cross-workspace privileges. Password attempts use Better Auth's limit
  of five per five minutes per client. Passwords are 16–128 characters at provisioning.
- `REVIEWER_PROVISION_ALLOWED=true` is an additional temporary CLI opt-in. Local and CI runs
  accept only local database hosts. Production CLI runs require `--production`
  inside the deployed API container, outside CI. The development seed's production refusal
  remains unchanged. Implementing this path does not authorize a production deployment/run.

- Owner-approved amendment (2026-12-24). Providing the API runtime secret `REVIEWER_PASSWORD`
  with login enabled opts into provisioning before listening, under the same runtime restrictions.
  Only the HTTP server entry point runs this step. A failure logs a sanitized error and allows
  normal service. The owner approved password synchronization for the marked demo account.
  Compare the configured secret under the provisioning lock. A mismatch invokes the audited
  rotation and revocation path. A match preserves access. Omitting the secret skips setup.
  All replicas must use the same secret, including on rollback.

## Consequences

The reviewer logs into AjkerHisab rather than the owner's email account. OAuth still needs
the normal workspace/scope consent. Store the account's login URL and password only in the
submission portal's secure reviewer fields. The account must remain usable for later reviews.

This is an ordinary writable synthetic workspace, not a sandbox of the whole application:
review actions can alter its records. Use supported corrections, never silent ledger resets.
The first seed's month and bill dates are recorded in the runbook; review evidence must match
the actual fixture. The login flag controls new password sign-ins; existing sessions/grants
use normal revocation, or explicit password rotation. Disabling the flag is not a promise of
instant session/grant revocation.

Sources: [OpenAI reviewer access](https://developers.openai.com/plugins/deploy/submission#complete-review-information),
[Better Auth passwords](https://better-auth.com/docs/authentication/email-password),
[Better Auth hooks](https://better-auth.com/docs/concepts/hooks).
