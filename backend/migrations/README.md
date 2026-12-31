# ExoQuest Ephemeral Competition Database Migrations & Seeds

This directory contains the production-grade PostgreSQL migrations and seed scripts for the isolated and ephemeral **Competition Database** (`exoquest_competition`).

## Architecture & Lifecycle
- **Physical Isolation:** Dedicated PostgreSQL instance separating high-frequency flag submissions and brute-force traffic from the permanent Core platform.
- **Logical Partitioning:** Hosts multiple competitions (e.g., `onectf`, `trialctf`) strictly separated via `competition_id` foreign keys and composite unique constraints.
- **Dual Authentication:** Supports both standalone guest participants (with mandatory email verification) and ExoQuest Core users (via OAuth 2.0).
- **Outbox Webhook Synchronization:** Staged payloads in `competition.outbox_events` are delivered via signed webhooks (`HMAC-SHA256`) to Core DB prior to database teardown.

## Migration Manifest
| Sequence | Up Migration | Down Migration | Description |
| :--- | :--- | :--- | :--- |
| `000001` | `000001_create_competition_schema.up.sql` | `000001_create_competition_schema.down.sql` | Organizers, competitions, teams, waves, scoring, outbox |
| `000002` | `000002_competition_enhancements.up.sql` | `000002_competition_enhancements.down.sql` | Partial unique OAuth indexes, team sizing checks, auto `updated_at` |
| `000003` | `000003_add_competition_verification_tokens.up.sql` | `000003_add_competition_verification_tokens.down.sql` | Competition email verification token columns |
| `000004` | `000004_add_missing_competition_tables.up.sql` | `000004_add_missing_competition_tables.down.sql` | Tables previously used by code but never migrated: `organizer_credentials`, `issues`, `cheat_logs` |
| `000005` | `000005_reconcile_live_competition_schema.up.sql` | `000005_reconcile_live_competition_schema.down.sql` | Reconciles `competitions` with the hand-modified live schema, adds the organizer-credentials UNIQUE + indexes, and `site_content` (CMS) |
| `000006` | `000006_platform_admins.up.sql` | `000006_platform_admins.down.sql` | Platform administrator accounts for the admin console |
| `000007` | `000007_participant_auth_sessions.up.sql` | `000007_participant_auth_sessions.down.sql` | Participant email OTPs, sliding refresh-token sessions, and linked Google/GitHub OAuth identities |
| `000008` | `000008_admin_audit_reject_moderation.up.sql` | `000008_admin_audit_reject_moderation.down.sql` | Admin competition edit audit fields and competition-level `reject` moderation actions |
| `000009` | `000009_host_pricing_and_payment.up.sql` | `000009_host_pricing_and_payment.down.sql` | Configurable host plans/features, payment QR settings, and host payment lifecycle columns |

> Migrations are applied manually with `psql` (no migration runner, no `schema_migrations` tracking). Apply in order. `IF NOT EXISTS` makes re-runs a no-op for existing objects but does **not** reconcile columns on tables that were created by hand.

## Seed Scripts (`../seeds/`)
- `01_demo_competition_onectf.sql`: Fully populated tournament instance (`OneCTF 2026`), organizer workspace, Alice as host, Warden scoped staff, Bob (OAuth) & Charlie (Guest) registrations, `ByteRangers` team, waves, Pwn challenge, first blood solve, score events, and staged outbox webhook event.

## Applying Migrations
### Local Docker (`exoquest-comp-db` on port 5433):
```powershell
Get-ChildItem .\migrations\*.up.sql | Sort-Object Name | ForEach-Object {
    Get-Content $_.FullName -Raw | docker exec -i exoquest-comp-db psql -U exoquest_comp_admin -d exoquest_competition
}
```
