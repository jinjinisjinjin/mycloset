# Operations checks and recovery rehearsal

The monitor runs outside the app backend. It can report a failed Supabase project
without depending on that project's database to send email. The private health
function returns aggregate counters and health flags, never account rows or OTPs.

## Local setup

Keep configuration in `.env.ops.local` (ignored by Git, permissions `0600`):

```dotenv
OPS_MONITOR_URL=https://YOUR_PROJECT.supabase.co/functions/v1/ops-health
OPS_MONITOR_TOKEN=GENERATE_A_PRIVATE_RANDOM_TOKEN_AT_LEAST_32_CHARACTERS
OPS_ALERT_TO=YOUR_PERSONAL_RECIPIENT
OPS_SMTP_HOST=YOUR_SMTP_HOST
OPS_SMTP_PORT=465
OPS_SMTP_USER=YOUR_SMTP_ACCOUNT
OPS_SMTP_PASSWORD=YOUR_SMTP_CLIENT_AUTHORIZATION_CODE
OPS_SMTP_FROM=YOUR_SMTP_ACCOUNT
```

Use a dedicated SMTP client authorization code, not the mailbox login password.
`OPS_MONITOR_TOKEN` must match the function's server-side secret. Never place
either credential in frontend environment variables, source, logs, or artifacts.

```sh
node --env-file=.env.ops.local scripts/ops/monitor.mjs --dry-run
node --env-file=.env.ops.local scripts/ops/monitor.mjs --test-email
node --env-file=.env.ops.local scripts/ops/monitor.mjs
```

The test-mail command sends a real test email to the configured recipient.
SMTP acceptance alone is not proof of receipt: confirm the receiving inbox.
For a computer using a VPN's synthetic DNS, optional local-only
`OPS_SMTP_CONNECT_HOST` and `OPS_SMTP_LOCAL_ADDRESS` can pin the resolved SMTP
address and source interface. TLS still verifies the original SMTP hostname.
Do not copy these local network overrides to hosted runners.

## Hosted activation

`operations-monitor.yml` runs every fifteen minutes only when the repository variable
`CLOSET_MONITOR_ENABLED` is `true`. Store the eight `OPS_*` connection values used
by that workflow in GitHub Actions encrypted secrets, not repository files.
The workflow must exist on the default branch. Scheduled runs can be delayed by
GitHub and do not provide an exact-time monitoring SLA.
Public-repository schedules are automatically disabled after 60 days without
repository activity. Re-enable the workflow on GitHub if that happens.

The current repository is public. The workflow uses standard Ubuntu runners;
check the repository's Actions and billing settings before enabling it. No paid
monitoring service is provisioned by these scripts.

To stop hosted monitoring, set `CLOSET_MONITOR_ENABLED` to `false`. Revoke the
SMTP authorization code at the provider and rotate `OPS_MONITOR_TOKEN` if needed.
The CLI never sends messages to recipients supplied in a web request.

Rules:

- Check database, authentication, private image storage and row security.
- Warn at 80% of the app's rolling hour/day SMS allocation; escalate at its cap.
- Report billing/configuration rejections, repeated failures and uncertain sends.
- Require two consecutive availability failures. Remind unresolved incidents at
  most once per six hours, with immediate severity escalation.
- Send a recovery only after that signal can actually be evaluated again.
  A missing probe cannot clear an existing SMS incident. A billing rejection
  remains until a later successful SMS delivery.
- Preserve unsent alerts/recoveries for retry. State is cached between runs.
  Cache loss can reset suppression history, so this is not durable incident storage.

App allocation counters are not the Aliyun monetary balance. Actual low-balance
notifications still depend on Aliyun's account message/contact settings.

## Capacity checks

Deploy `20261203020000_capacity_metrics.sql` and the updated `ops-health` function.
Set server-only `OPS_STORAGE_BUDGET_BYTES` and `OPS_DATABASE_BUDGET_BYTES` to positive
byte budgets. The current early-test allocation is 512 MiB for this project's
files and 500 MiB for its database. These thresholds send warnings; they do not
block users, modify provider quotas, delete files or upgrade a plan.
Storage sums all buckets in this project, not only currently referenced garments.
Other projects in the organization share provider allowances but are not included
in this project's live totals. Confirm the organization dashboard before expanding.
Live bytes are not the provider's storage GB-hours billing-period average.

Warn at 80% of each budget and escalate at 100%. Missing statistics, unknown file
sizes or missing budget configuration remain unavailable and cannot clear an
existing capacity alarm. The private endpoint reports only aggregate account
counts/maxima, never account IDs or clothing/photo contents. Rows that cannot be
matched to a current Auth UID are counted separately; no ownership is guessed.

Billing-period egress is explicitly `not_connected`. The existing service role
cannot read the platform dashboard's organization billing API. Do not upload a
broad personal/dashboard credential to work around this or infer monthly egress
from stored bytes. Use the Supabase organization Usage page until a supported,
appropriately scoped billing feed is connected. Automatic egress alerts are not
claimed by this implementation.

## Isolated database recovery

```sh
bun run verify:recovery
node scripts/ops/recovery-drill.mjs --data=/PRIVATE/independent-fixture.json --output=/PRIVATE/rehearsal
```

The drill accepts no production database connection. It creates temporary PGlite
PostgreSQL databases from the captured production business schema. The checked-in
schema snapshot contains table/type/function/policy definitions only, no user rows
or credentials. Refresh it when changing the production schema.

The drill restores all five business tables, encrypted archive contents and
private image bytes. It checks tampering, wrong passwords, account isolation,
session revocation, same-day independent favorites and transactional rollback.
It adds 10,000 valid clothing records and 2,000 outfits/favorites to exercise a
large logical backup and restore. These reuse a fixture image: they are not a
10,000-photo device benchmark.

`.csydb` files are administrative rehearsal archives, distinct from the app's
`.csybackup` user files. The generated key file is private. Remove rehearsal keys
and data according to local retention needs; do not upload them as public CI
artifacts. This does not restore Supabase Auth passwords, real sessions, provider
configuration, or an actual Storage bucket. A managed-platform disaster restore
needs a separate provider-level plan and rehearsal.
