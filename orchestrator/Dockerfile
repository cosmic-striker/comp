# syntax=docker/dockerfile:1
# ExoQuest Orchestrator (Go) - Alpine
#
# The orchestrator is the only process allowed to talk to the Docker daemon, so it
# shells out to the docker CLI (DOCKER_BIN=docker). Run it with the socket mounted:
#   docker run --group-add <docker-gid> -v /var/run/docker.sock:/var/run/docker.sock ...
# and keep port 5007 on a private network (do not publish it to the public internet).
#
# Note: the repository has no go.mod/go.sum yet; the build initialises a module for
# the stdlib-only sources. Add go.mod/go.sum to the repo and drop that step later.

FROM golang:1.26-alpine AS builder
WORKDIR /src
ENV GOTOOLCHAIN=auto
RUN apk add --no-cache git ca-certificates tzdata
COPY *.go ./
RUN go mod init exoquest.local/orchestrator
RUN CGO_ENABLED=0 GOOS=linux go build -trimpath -ldflags="-s -w" -o /out/orchestrator .

FROM alpine:3.22
RUN apk add --no-cache ca-certificates tzdata docker-cli \
 && addgroup -g 1001 -S orch && adduser -S orch -u 1001 -G orch
WORKDIR /app
COPY --from=builder /out/orchestrator /usr/local/bin/orchestrator
RUN mkdir -p /app/data && chown -R orch:orch /app/data
USER orch
VOLUME ["/app/data"]
EXPOSE 5007
ENV ORCH_ADDR=0.0.0.0:5007 \
    ORCH_STATE_FILE=/app/data/state.json
HEALTHCHECK --interval=15s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:5007/v1/health || exit 1
ENTRYPOINT ["orchestrator"]
