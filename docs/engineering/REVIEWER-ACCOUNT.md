# Reviewer account provisioning

Account: **demo@ajkerhisab.com**, workspace **AjkerHisab Demo — fictional data**.
This owner-approved exception is described in [ADR-0011](../adr/0011-reviewer-account.md).
The reviewer password is an AjkerHisab credential; no mailbox password or email code is needed.
Normal users continue to sign in through email links or configured Google sign-in.

## Included fixture

All amounts are BDT; transactions use bigint poisha through the normal domain services.
The seed uses the current Asia/Dhaka month. Opening balances are dated the last day of the
previous month; the four transactions are dated the first day of the seed month, so seeding
also works before the fifth day of a month.

| Record                   | Synthetic value                                                                                         |
| ------------------------ | ------------------------------------------------------------------------------------------------------- |
| Cash account             | Plugin Review Cash; opening ৳10,000.00                                                                  |
| Bank account             | Plugin Review Bank; opening ৳50,000.00                                                                  |
| Categories               | Plugin Review Salary, Plugin Review Groceries, Plugin Review Transport, plus normal defaults            |
| Income                   | ৳20,000.00 into Bank; Plugin review salary                                                              |
| Expenses                 | ৳500.00 and ৳200.00 from Cash; Plugin review shop and Plugin review bus                                 |
| Internal transfer record | ৳1,000.00 from Bank to Cash; no funds actually move                                                     |
| Budget                   | Groceries, ৳2,000.00 for the seed month                                                                 |
| Savings goal             | Plugin Review Emergency Fund, target ৳10,000.00, initially ৳0.00 saved                                  |
| Open bills               | Plugin Review Overdue ৳500.00 yesterday; Internet ৳1,200.00 in five days; Later ৳2,500.00 in fifty days |
| Features                 | Personal Finance through normal availability; AI Connect enabled                                        |

Baseline: Cash ৳10,300.00, Bank ৳69,000.00; seed-month income ৳20,000.00, expenses ৳700.00.
Groceries budget: ৳500.00 spent and ৳1,500.00 remaining. The internal transfer and opening
balances are not income/expense. No MCP grant is pre-approved: the reviewer consents normally.

## Local verification

Build the API and dependencies first (`pnpm build`). Use the ordinary local database from
`apps/api/.env`; never point local tools at production. Supply a unique 16–128 character
password with your shell's hidden input or a secret manager, not a literal in shell history.
For example, from Bash in the repository root:

```bash
read -r -s -p 'Reviewer password: ' REVIEWER_PASSWORD
export REVIEWER_PASSWORD
REVIEWER_LOGIN_ENABLED=true REVIEWER_PROVISION_ALLOWED=true pnpm --filter @ajkerhisab/api reviewer:provision
unset REVIEWER_PASSWORD
```

Enable `REVIEWER_LOGIN_ENABLED=true` on the local API to show the reviewer button. The CLI
prints only completion status and fixture month, never credentials. Local/CI remote database
URLs are refused. Repeating with the same password is a no-op after checking the completion
marker. A different password is refused unless explicit rotation was requested.

## Production execution after approval

### Automatic setup in Dokploy

Set `REVIEWER_LOGIN_ENABLED=true` and supply `REVIEWER_PASSWORD` (16–128 characters)
as a private API runtime variable. Deploy the updated API with migrations already applied.
No CLI opt-in is required. Check the API logs for `ReviewerStartup` and verify login using
steps 3–4 below. The first startup creates the fixture (`created`). For a marked reviewer,
a matching password preserves sessions and grants (`exists`). A different password updates the
hash, ends reviewer sessions and revokes AI grants (`rotated`). Reconnect and consent again.
Financial history is preserved. An unmarked identity or missing credential blocks synchronization
and logs an error without interrupting normal service.

Keep the same runtime secret across all API replicas and rollbacks. A stale value can restore
an old password on restart. Update the private review portal after changing credentials.
Omitting the variable leaves the stored password in place and disables synchronization.
A configured secret can recreate a deleted demo on restart. Keep it out of build arguments
and client apps.

### Manual alternative

Production changes require explicit approval. Never run the development scenario seed against production or
connect a local process to its database. Migrations/reference data must already be current.

1. Deploy the reviewed code through the usual staging/production release process. Set
   `REVIEWER_LOGIN_ENABLED=true` on the production API and verify it reports the method.
2. Run provisioning from the VPS host against its running production API container. Set
   `AJKERHISAB_API_CONTAINER` to the actual container name/id. In Bash, read the password
   without echoing it, pass it via the environment to `docker exec`, and clear it afterward:

```bash
read -r -s -p 'Reviewer password: ' REVIEWER_PASSWORD
export REVIEWER_PASSWORD
docker exec -w /app -e REVIEWER_LOGIN_ENABLED=true -e REVIEWER_PROVISION_ALLOWED=true -e REVIEWER_PASSWORD "$AJKERHISAB_API_CONTAINER" node dist/cli/provision-reviewer.js --production
unset REVIEWER_PASSWORD
```

Only `demo@ajkerhisab.com` is created. An existing non-provisioned account at that address is
refused; investigate its ownership/data before proposing a separate migration. No record is
deleted or silently replaced. Credentials are not part of the normal application environment
schema, package ZIP or repository. Keep the password in the operator's password manager.

3. Open a fresh browser session at `https://app.ajkerhisab.com/sign-in`, select **Reviewer
   sign-in**, enter the supplied password, and verify the seeded workspace. Test a real
   ChatGPT OAuth connection, consent and all review cases. Confirm unauthorized workspace
   access is refused; make changes only to this fictional workspace.
4. Put login URL, email, password, workspace and exact steps only into the submission portal's
   secure reviewer-access fields. Do not share Gmail access or include secrets in recordings.

## Re-runs and password rotation

The seed is atomic and serialized. A failed run leaves no partial identity or ledger.
Successful re-runs preserve existing records, dates, balances and user changes. Bills therefore
age normally and the original budget remains in its seed month. Rebaseline review cases from
the app before a later review; update open bills through normal UI workflows when necessary.
Never delete posted history to reset a demo.

For manual rotation, first update or remove the startup secret in Dokploy. Use a new securely supplied password and add `--rotate-password`
to the same command (keep `--production` for a production invocation). This revokes that
account's sessions and AI grants and leaves its financial records untouched. Update the
secure reviewer credentials and reconnect/re-consent as required. If the account is absent,
the flag permits its initial provisioning instead.

Turning `REVIEWER_LOGIN_ENABLED=false` hides and refuses new password sign-ins. It does not
revoke already issued sessions/grants; use normal revocation or explicit rotation for that.

## Verification

Results are recorded in [PROGRESS.md](PROGRESS.md). Coverage includes the default-off boundary,
wrong identity even with a stored password, wrong password, closed credential lifecycle
routes, CSRF, no token in login JSON, cross-workspace refusal, normal OAuth consent/refresh,
rollback, concurrent seed retries, balanced/idempotent financial writes and password rotation.
Browser coverage exercises reviewer login through the same-origin proxy on desktop and mobile.

Local results (2026-12-24, Node 26.13.0): repository lint, typecheck, 491 unit tests and build
passed. Full integration: 307 passed (API 281, database 26). Full browser suites: 99 web and
107 marketing passed, with four existing skips in total. Reviewer login, empty-password
validation and Bangla dark-mode/narrow layouts passed on desktop and mobile; the screenshot
was visually inspected. Watch-path and diff whitespace checks passed. The owner subsequently confirmed production sign-in and provided a recorded demo. Portal review remains pending.
