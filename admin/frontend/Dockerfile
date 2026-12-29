# syntax=docker/dockerfile:1
# ExoQuest Competition Config (Next.js standalone) - Alpine
# Build context should be this directory (ExoQuest-CTF-Competitions-Config-Page/frontend).

FROM node:24-alpine AS deps
RUN apk add --no-cache libc6-compat
WORKDIR /app
COPY package.json package-lock.json* ./
RUN if [ -f package-lock.json ]; then npm ci; else npm install; fi

FROM node:24-alpine AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1 \
    NODE_ENV=production

ARG NEXT_PUBLIC_CONSOLE_SURFACE=organizer
ARG NEXT_PUBLIC_API_URL
ARG NEXT_PUBLIC_SITE_URL
ARG NEXT_PUBLIC_COMPETITION_CONFIG_API_URL
ARG NEXT_PUBLIC_COMPETITION_ARENA_URL
ARG NEXT_PUBLIC_COMPETITIONS_API_URL
ARG NEXT_PUBLIC_LANDING_PAGE_URL
ARG NEXT_PUBLIC_PRACTICES_URL
ARG NEXT_PUBLIC_MAIN_URL
ARG NEXT_PUBLIC_WRITEUP_URL
ARG NEXT_PUBLIC_ALLOW_INSECURE_API
ENV NEXT_PUBLIC_CONSOLE_SURFACE=$NEXT_PUBLIC_CONSOLE_SURFACE \
    NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL \
    NEXT_PUBLIC_SITE_URL=$NEXT_PUBLIC_SITE_URL \
    NEXT_PUBLIC_COMPETITION_CONFIG_API_URL=$NEXT_PUBLIC_COMPETITION_CONFIG_API_URL \
    NEXT_PUBLIC_COMPETITION_ARENA_URL=$NEXT_PUBLIC_COMPETITION_ARENA_URL \
    NEXT_PUBLIC_COMPETITIONS_API_URL=$NEXT_PUBLIC_COMPETITIONS_API_URL \
    NEXT_PUBLIC_LANDING_PAGE_URL=$NEXT_PUBLIC_LANDING_PAGE_URL \
    NEXT_PUBLIC_PRACTICES_URL=$NEXT_PUBLIC_PRACTICES_URL \
    NEXT_PUBLIC_MAIN_URL=$NEXT_PUBLIC_MAIN_URL \
    NEXT_PUBLIC_WRITEUP_URL=$NEXT_PUBLIC_WRITEUP_URL \
    NEXT_PUBLIC_ALLOW_INSECURE_API=$NEXT_PUBLIC_ALLOW_INSECURE_API

RUN mkdir -p public && npm run build

FROM node:24-alpine AS runner
RUN apk add --no-cache tini wget
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3006 \
    HOSTNAME=0.0.0.0

RUN addgroup -g 1001 -S nodejs && adduser -S nextjs -u 1001 -G nodejs

COPY --from=builder /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static

USER nextjs
EXPOSE 3006 3008

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD wget --no-verbose --tries=1 --spider "http://127.0.0.1:${PORT}/" || exit 1

ENTRYPOINT ["/sbin/tini", "--"]
CMD ["node", "server.js"]
