# ExoQuest Competitions

Self-contained CTF competition product: arena, admin console, APIs, orchestrator, and its own PostgreSQL + Redis.

## Services

| Service | Port | Description |
| --- | --- | --- |
| `proxy` | `3002`, `5002`, `3006`, `5006` | Nginx edge: public routes, upstream retries, arena API/WS routing, public-page cache |
| `frontend` | internal `3002` (3 replicas) | Arena Next.js app (participants, teams, scoreboard, warden) |
| `backend` | internal `5002` | Arena API + WebSocket + participant/staff auth |
| `admin-frontend` | internal `3006` | Admin console (platform admins + organizers/staff) |
| `admin-backend` | internal `5006` | Competition config API + platform admin/staff auth |
| `orchestrator` | `127.0.0.1:5007` | Challenge container orchestrator (localhost only) |
| `comp-db` | internal | PostgreSQL 16 (`Dockerfile.db`) |
| `comp-redis` | internal | Redis 7 |

`proxy` publishes the host-facing ports. The frontends listen only on the
internal Compose network; arena `/api/*` and `/ws` requests are routed by
Nginx to `backend`, while other arena requests go to the replicated frontend
service. Organizer/admin studio requests on `:3006` use the admin frontend and
`/api/*` goes to `admin-backend`. Set `BACKEND_INTERNAL_URL` only if the arena
frontend rewrite must target a non-default backend address.

Public anonymous GETs for `/`, `/competitions`, and competition rules/scoreboard
pages receive short `Cache-Control` headers and are micro-cached by Nginx for
30 seconds. Requests carrying cookies/authorization or Next.js RSC/prefetch
headers bypass the cache; API routes and authenticated pages are never cached.
Nginx uses upstream `max_fails=0`, short connect timeouts and bounded retries
so a slow frontend replica does not cascade into a 502 storm. The arena
frontend runs via `server-wrapper.cjs` to raise the listen backlog and keep
connections alive for 65 seconds; each frontend replica has a `2.0` CPU limit
and the proxy has `1.0` CPU. These settings are in `docker-compose.yaml`,
`nginx/nginx.conf`, and `nginx/proxy_params.conf`.

No Accounts or other ExoQuest product dependency.

## Setup

1. Copy `.env.example` to `.env` and fill every key. At minimum:
   - `COMP_POSTGRES_USER`, `COMP_POSTGRES_PASSWORD`, `COMP_POSTGRES_DB`
   - `JWT_SECRET` (>=32 chars, shared by both backends), `JWT_REFRESH_SECRET` (>=32 chars)
   - `STAFF_PASSWORD_ENC_KEY` (32 random bytes, base64)
   - `BOOTSTRAP_ADMIN_USERNAME`, `BOOTSTRAP_ADMIN_EMAIL`, `BOOTSTRAP_ADMIN_PASSWORD`
   - `ORCH_SECRET` (>=32 chars), `DOCKER_GID` (host docker group GID; `0` on Docker Desktop)
   - `NEXT_PUBLIC_*` URLs for the frontends
2. Start:

```bash
docker compose up -d --build
```

3. Open the arena at `http://localhost:3002` and the admin console at
   `http://localhost:3006` (platform admin login: `/auth/admin-login`, organizer/staff
   login: `/auth/organizer-login`).

The platform admin is created on first startup only when `competition.platform_admins`
is empty. Database migrations run only on an empty data volume.

## Auth

- Arena cookies: `exq_comp_access_token`, `exq_comp_organizer_token`
  (localStorage persist key `exq-comp-auth-storage`).
- Admin console cookies: `exq_comp_admin_access_token`,
  `exq_comp_admin_organizer_token` (persist key `exq-comp-admin-auth-storage`).
- Participants register/login at `/api/participant/register` and `/api/participant/login`
  on the arena API (`5002`).
- Staff/organizers login at `/api/competitions/organizer/login`.
- Platform admins login at `/api/admin/login` on the admin API (`5006`).

## Useful commands

```bash
docker compose logs -f backend admin-backend
docker compose down
docker compose down -v   # also wipes comp-db data
```
# comp
