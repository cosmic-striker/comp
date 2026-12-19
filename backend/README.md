# ExoQuest Competitions Arena Backend

Go Fiber API for the competition arena, running on port `5002`.

- Database: `COMPETITION_DATABASE_URL` / `DATABASE_URL` (isolated `comp-db`).
- Redis: `REDIS_URL` (`comp-redis`).
- Auth: local participants, teams, and organizers/staff. Cookies
  `exq_comp_access_token` and `exq_comp_organizer_token` (plus `Authorization: Bearer`).
  No Accounts dependency.
- Migrations live in `migrations/` and are applied by `Dockerfile.db` on first database
  initialization only (including both `000003_*` migrations and
  `000006_platform_admins.up.sql`).
- No demo/mock seeds are included.

Health: `GET /health`.

Local key endpoints:

| Method | Endpoint |
| --- | --- |
| `POST` | `/api/participant/register` |
| `POST` | `/api/participant/login` |
| `GET` | `/api/auth/me` |
| `POST` | `/api/auth/logout` |
| `POST` | `/api/competitions/organizer/login` |
| `GET` | `/api/competitions/organizer/me` |
| `POST` | `/api/competitions/:id/register` |
| `GET` | `/ws/competition/:id` |

Run through `../docker-compose.yaml`.
