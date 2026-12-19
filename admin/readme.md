# Competitions Admin Console

Next.js console on port `3006` for platform admins and competition organizers/staff.

- Platform admin login: `/auth/admin-login` -> `POST /api/admin/login` on the admin API
  (`5006`).
- Organizer/staff login: `/auth/organizer-login` ->
  `POST /api/competitions/organizer/login`.
- Cookies: `exq_comp_admin_access_token`, `exq_comp_admin_organizer_token`.
- Storage persist key: `exq-comp-admin-auth-storage`.

Run through `../docker-compose.yaml` (`admin-frontend` service). No Accounts links or
cross-product auth.
