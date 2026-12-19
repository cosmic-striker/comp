# ExoQuest Orchestrator

Challenge container orchestrator for ExoQuest Competitions.

- Listens on `ORCH_ADDR` (compose sets `0.0.0.0:5007`, published to `127.0.0.1:5007`).
- Requires `ORCH_SECRET` (>= 32 chars).
- State file: `ORCH_STATE_FILE` (compose mounts `orch-data` at `/app/data`).
- Needs Docker socket access (`/var/run/docker.sock` and host `DOCKER_GID`).

See `config.go` for all `ORCH_*` variables and `../docker-compose.yaml` for defaults.
