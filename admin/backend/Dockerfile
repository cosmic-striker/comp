# syntax=docker/dockerfile:1
# ExoQuest Competition Config API (Go) - Alpine

FROM golang:1.26-alpine AS builder
WORKDIR /src
ENV GOTOOLCHAIN=auto
RUN apk add --no-cache git ca-certificates tzdata
COPY go.mod go.sum ./
RUN go mod download
COPY . .
RUN CGO_ENABLED=0 GOOS=linux go build -trimpath -ldflags="-s -w" -o /out/server ./cmd/server

FROM alpine:3.22 AS runner
RUN apk add --no-cache ca-certificates tzdata \
 && addgroup -g 1001 -S app && adduser -S app -u 1001 -G app
WORKDIR /app
COPY --from=builder /out/server ./server
RUN mkdir -p /app/uploads/docker-tars /app/uploads/attachments && chown -R app:app /app
USER app
EXPOSE 5006
ENV PORT=5006
HEALTHCHECK --interval=15s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:5006/health || exit 1
CMD ["./server"]
