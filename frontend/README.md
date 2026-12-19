# ExoQuest Competitions Arena Frontend

Next.js arena on port `3002` with local participant and staff auth.

- API: `NEXT_PUBLIC_COMPETITION_API_URL` / `NEXT_PUBLIC_API_URL` (`http://localhost:5002`).
- Config API: `NEXT_PUBLIC_COMPETITION_CONFIG_API_URL` / `NEXT_PUBLIC_CONFIG_API_URL`
  (`http://localhost:5006`).
- Auth cookies: `exq_comp_access_token`, `exq_comp_organizer_token`;
  localStorage persist key `exq-comp-auth-storage`.
- Participant login/register and staff login are handled locally; there is no Accounts
  SSO or OAuth callback flow.

Run through `../docker-compose.yaml` (`frontend` service). Build-time `NEXT_PUBLIC_*`
values are passed as Docker build args.
