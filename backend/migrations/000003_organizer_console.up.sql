-- =============================================================================
-- 000003 — Organizer Console (monthly plans, quota, staff credentials,
--          notifications, issues, media). Target: Supabase Postgres.
-- Idempotent: safe to re-run.
-- =============================================================================
BEGIN;

CREATE EXTENSION IF NOT EXISTS citext;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- -----------------------------------------------------------------------------
-- 1. Organizer accounts (extends competition.organizers)
-- -----------------------------------------------------------------------------
ALTER TABLE competition.organizers
    ADD COLUMN IF NOT EXISTS username      CITEXT NULL,
    ADD COLUMN IF NOT EXISTS password_hash TEXT NULL,
    ADD COLUMN IF NOT EXISTS status        VARCHAR(20) NOT NULL DEFAULT 'active',
    ADD COLUMN IF NOT EXISTS display_name  VARCHAR(160) NULL,
    ADD COLUMN IF NOT EXISTS organization  VARCHAR(200) NULL,
    ADD COLUMN IF NOT EXISTS phone         VARCHAR(40) NULL,
    ADD COLUMN IF NOT EXISTS requested_plan VARCHAR(20) NULL,
    ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMPTZ NULL,
    ADD COLUMN IF NOT EXISTS legacy_id     TEXT NULL;

ALTER TABLE competition.organizers DROP CONSTRAINT IF EXISTS chk_organizer_status;
ALTER TABLE competition.organizers ADD CONSTRAINT chk_organizer_status
    CHECK (status IN ('active', 'suspended', 'pending_payment', 'pending_approval', 'rejected'));
CREATE UNIQUE INDEX IF NOT EXISTS uq_organizers_username ON competition.organizers(username) WHERE username IS NOT NULL;
-- Email is a login identifier, so it must be unique. Skip (with a notice)
-- rather than abort the migration if legacy rows contain duplicates.
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM competition.organizers GROUP BY contact_email HAVING COUNT(*) > 1) THEN
        RAISE NOTICE 'uq_organizers_email skipped: duplicate contact_email rows exist. Deduplicate, then re-run.';
    ELSE
        CREATE UNIQUE INDEX IF NOT EXISTS uq_organizers_email ON competition.organizers(contact_email);
    END IF;
END $$;
CREATE UNIQUE INDEX IF NOT EXISTS uq_organizers_legacy ON competition.organizers(legacy_id) WHERE legacy_id IS NOT NULL;

-- -----------------------------------------------------------------------------
-- 2. Plans & subscriptions (28-day cycles). Quota limits are enforced by
--    CHECK constraints, so a reservation can never oversubscribe the pool.
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS competition.organizer_plans (
    id              VARCHAR(20) PRIMARY KEY,
    name            VARCHAR(60) NOT NULL,
    hours_per_cycle NUMERIC(8,2) NOT NULL,
    max_event_hours NUMERIC(8,2) NOT NULL,
    cpu             NUMERIC(6,2) NOT NULL,
    memory_mb       INTEGER NOT NULL,
    storage_gb      INTEGER NOT NULL,
    instances       INTEGER NOT NULL,
    negotiable      BOOLEAN NOT NULL DEFAULT FALSE,
    price_monthly   INTEGER NULL,
    features        JSONB NOT NULL DEFAULT '[]'::jsonb,
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS competition.organizer_subscriptions (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organizer_id     UUID NOT NULL REFERENCES competition.organizers(id) ON DELETE CASCADE,
    plan_id          VARCHAR(20) NOT NULL REFERENCES competition.organizer_plans(id),
    status           VARCHAR(20) NOT NULL DEFAULT 'active'
                     CHECK (status IN ('active', 'expired', 'cancelled', 'pending_payment')),
    cycle_start      TIMESTAMPTZ NOT NULL,
    cycle_end        TIMESTAMPTZ NOT NULL,
    hours_total      NUMERIC(8,2) NOT NULL,
    max_event_hours  NUMERIC(8,2) NOT NULL,
    hours_reserved   NUMERIC(8,2) NOT NULL DEFAULT 0,
    hours_consumed   NUMERIC(8,2) NOT NULL DEFAULT 0,
    cpu_total        NUMERIC(6,2) NOT NULL,
    memory_mb_total  INTEGER NOT NULL,
    storage_gb_total INTEGER NOT NULL,
    instances_total  INTEGER NOT NULL,
    cpu_alloc        NUMERIC(6,2) NOT NULL DEFAULT 0,
    memory_mb_alloc  INTEGER NOT NULL DEFAULT 0,
    storage_gb_alloc INTEGER NOT NULL DEFAULT 0,
    instances_alloc  INTEGER NOT NULL DEFAULT 0,
    grandfathered    BOOLEAN NOT NULL DEFAULT FALSE,
    payment_ref      TEXT NULL,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_sub_cycle   CHECK (cycle_end > cycle_start),
    CONSTRAINT chk_sub_hours   CHECK (hours_reserved >= 0 AND hours_consumed >= 0 AND hours_reserved + hours_consumed <= hours_total + 0.01),
    CONSTRAINT chk_sub_cpu     CHECK (cpu_alloc >= 0 AND cpu_alloc <= cpu_total),
    CONSTRAINT chk_sub_memory  CHECK (memory_mb_alloc >= 0 AND memory_mb_alloc <= memory_mb_total),
    CONSTRAINT chk_sub_storage CHECK (storage_gb_alloc >= 0 AND storage_gb_alloc <= storage_gb_total),
    CONSTRAINT chk_sub_inst    CHECK (instances_alloc >= 0 AND instances_alloc <= instances_total)
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_sub_one_active ON competition.organizer_subscriptions(organizer_id) WHERE status = 'active';
CREATE INDEX IF NOT EXISTS idx_sub_org ON competition.organizer_subscriptions(organizer_id, cycle_end DESC);

CREATE TABLE IF NOT EXISTS competition.organizer_usage_ledger (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organizer_id    UUID NOT NULL REFERENCES competition.organizers(id) ON DELETE CASCADE,
    subscription_id UUID NULL REFERENCES competition.organizer_subscriptions(id) ON DELETE SET NULL,
    competition_id  UUID NULL REFERENCES competition.competitions(id) ON DELETE SET NULL,
    kind            VARCHAR(16) NOT NULL CHECK (kind IN ('reserve', 'settle', 'release', 'expire', 'adjust')),
    hours_delta     NUMERIC(8,2) NOT NULL DEFAULT 0,
    cpu_delta       NUMERIC(6,2) NOT NULL DEFAULT 0,
    memory_mb_delta INTEGER NOT NULL DEFAULT 0,
    storage_gb_delta INTEGER NOT NULL DEFAULT 0,
    instances_delta INTEGER NOT NULL DEFAULT 0,
    reason          TEXT NULL,
    actor           TEXT NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_ledger_org ON competition.organizer_usage_ledger(organizer_id, created_at DESC);

-- -----------------------------------------------------------------------------
-- 3. Competitions: ownership, quota and plan fields
-- -----------------------------------------------------------------------------
ALTER TABLE competition.competitions DROP CONSTRAINT IF EXISTS competitions_status_check;
ALTER TABLE competition.competitions DROP CONSTRAINT IF EXISTS chk_comp_status;
ALTER TABLE competition.competitions ADD CONSTRAINT chk_comp_status CHECK (status IN
    ('draft', 'pending', 'published', 'registration_open', 'live', 'ended', 'archived', 'trashed', 'cancelled', 'rejected'));

ALTER TABLE competition.competitions
    ADD COLUMN IF NOT EXISTS plan             VARCHAR(20) NULL,
    ADD COLUMN IF NOT EXISTS approval_status  VARCHAR(20) NOT NULL DEFAULT 'approved',
    ADD COLUMN IF NOT EXISTS rejection_reason TEXT NULL,
    ADD COLUMN IF NOT EXISTS visibility       VARCHAR(16) NOT NULL DEFAULT 'public',
    ADD COLUMN IF NOT EXISTS dynamic_scoring  BOOLEAN NOT NULL DEFAULT TRUE,
    ADD COLUMN IF NOT EXISTS features         JSONB NOT NULL DEFAULT '{}'::jsonb,
    ADD COLUMN IF NOT EXISTS organizer_email  CITEXT NULL,
    ADD COLUMN IF NOT EXISTS organizer_name   VARCHAR(160) NULL,
    ADD COLUMN IF NOT EXISTS organization     VARCHAR(200) NULL,
    ADD COLUMN IF NOT EXISTS contact_phone    VARCHAR(40) NULL,
    ADD COLUMN IF NOT EXISTS subscription_id  UUID NULL REFERENCES competition.organizer_subscriptions(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS quota_state      VARCHAR(20) NOT NULL DEFAULT 'none',
    ADD COLUMN IF NOT EXISTS hours_reserved   NUMERIC(8,2) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS hours_settled    NUMERIC(8,2) NULL,
    ADD COLUMN IF NOT EXISTS res_cpu          NUMERIC(6,2) NULL,
    ADD COLUMN IF NOT EXISTS res_memory_mb    INTEGER NULL,
    ADD COLUMN IF NOT EXISTS res_storage_gb   INTEGER NULL,
    ADD COLUMN IF NOT EXISTS res_instances    INTEGER NULL,
    ADD COLUMN IF NOT EXISTS actual_started_at TIMESTAMPTZ NULL,
    ADD COLUMN IF NOT EXISTS actual_ended_at  TIMESTAMPTZ NULL,
    ADD COLUMN IF NOT EXISTS legacy_id        TEXT NULL;

ALTER TABLE competition.competitions DROP CONSTRAINT IF EXISTS chk_comp_quota_state;
ALTER TABLE competition.competitions ADD CONSTRAINT chk_comp_quota_state
    CHECK (quota_state IN ('none', 'reserved', 'settled', 'released', 'grandfathered'));
CREATE INDEX IF NOT EXISTS idx_comp_organizer ON competition.competitions(organizer_id, starts_at DESC);
CREATE INDEX IF NOT EXISTS idx_comp_quota_open ON competition.competitions(ends_at) WHERE quota_state = 'reserved';
CREATE UNIQUE INDEX IF NOT EXISTS uq_comp_legacy ON competition.competitions(legacy_id) WHERE legacy_id IS NOT NULL;

-- -----------------------------------------------------------------------------
-- 4. Staff credentials (organizer / warden / event_moderator logins per event)
-- -----------------------------------------------------------------------------
ALTER TABLE competition.competition_staff ALTER COLUMN core_user_id DROP NOT NULL;
-- Accept both spellings of the moderator role (apps write 'moderator').
ALTER TABLE competition.competition_staff DROP CONSTRAINT IF EXISTS competition_staff_role_check;
ALTER TABLE competition.competition_staff DROP CONSTRAINT IF EXISTS chk_staff_role;
ALTER TABLE competition.competition_staff ADD CONSTRAINT chk_staff_role
    CHECK (role IN ('organizer', 'warden', 'moderator', 'event_moderator'));
ALTER TABLE competition.competition_staff ALTER COLUMN assigned_by DROP NOT NULL;
ALTER TABLE competition.competition_staff
    ADD COLUMN IF NOT EXISTS username             CITEXT NULL,
    ADD COLUMN IF NOT EXISTS email                CITEXT NULL,
    ADD COLUMN IF NOT EXISTS password_hash        TEXT NULL,
    ADD COLUMN IF NOT EXISTS password_enc         TEXT NULL,
    ADD COLUMN IF NOT EXISTS organizer_id         UUID NULL REFERENCES competition.organizers(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS one_time_login_token TEXT NULL,
    ADD COLUMN IF NOT EXISTS token_expires_at     TIMESTAMPTZ NULL,
    ADD COLUMN IF NOT EXISTS last_login_at        TIMESTAMPTZ NULL,
    ADD COLUMN IF NOT EXISTS created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    ADD COLUMN IF NOT EXISTS legacy_id            TEXT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_staff_comp_username ON competition.competition_staff(competition_id, username) WHERE username IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_staff_legacy ON competition.competition_staff(legacy_id) WHERE legacy_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_staff_token ON competition.competition_staff(one_time_login_token) WHERE one_time_login_token IS NOT NULL;

-- -----------------------------------------------------------------------------
-- 5. Notifications, audit log, issues, anti-cheat flags, media
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS competition.organizer_notifications (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organizer_id   UUID NOT NULL REFERENCES competition.organizers(id) ON DELETE CASCADE,
    competition_id UUID NULL REFERENCES competition.competitions(id) ON DELETE CASCADE,
    type           VARCHAR(40) NOT NULL,
    severity       VARCHAR(10) NOT NULL DEFAULT 'info' CHECK (severity IN ('info', 'warning', 'critical')),
    title          TEXT NOT NULL,
    body           TEXT NULL,
    link           TEXT NULL,
    dedupe_key     TEXT NULL,
    read_at        TIMESTAMPTZ NULL,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_onotif_org ON competition.organizer_notifications(organizer_id, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS uq_onotif_dedupe ON competition.organizer_notifications(organizer_id, dedupe_key) WHERE dedupe_key IS NOT NULL;

CREATE TABLE IF NOT EXISTS competition.organizer_audit_log (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organizer_id UUID NOT NULL REFERENCES competition.organizers(id) ON DELETE CASCADE,
    action       VARCHAR(60) NOT NULL,
    target_type  VARCHAR(40) NULL,
    target_id    TEXT NULL,
    ip           TEXT NULL,
    user_agent   TEXT NULL,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_oaudit_org ON competition.organizer_audit_log(organizer_id, created_at DESC);

CREATE TABLE IF NOT EXISTS competition.issues (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    competition_id UUID NOT NULL REFERENCES competition.competitions(id) ON DELETE CASCADE,
    reported_by    TEXT NOT NULL,
    role           VARCHAR(24) NULL,
    title          TEXT NOT NULL,
    description    TEXT NULL,
    category       VARCHAR(40) NOT NULL DEFAULT 'other',
    severity       VARCHAR(10) NOT NULL DEFAULT 'medium' CHECK (severity IN ('low', 'medium', 'high', 'critical')),
    status         VARCHAR(16) NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'investigating', 'resolved', 'dismissed')),
    resolution     TEXT NULL,
    resolved_by    TEXT NULL,
    legacy_id      TEXT NULL,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_issues_comp ON competition.issues(competition_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_issues_updated ON competition.issues(updated_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS uq_issues_legacy ON competition.issues(legacy_id) WHERE legacy_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS competition.cheat_flags (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    competition_id UUID NOT NULL REFERENCES competition.competitions(id) ON DELETE CASCADE,
    kind           VARCHAR(40) NOT NULL,           -- flag_collision | shared_ip | velocity | other
    details        JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_cheat_comp ON competition.cheat_flags(competition_id, created_at DESC);

CREATE TABLE IF NOT EXISTS competition.media_uploads (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    filename     TEXT UNIQUE NOT NULL,
    content_type VARCHAR(80) NOT NULL,
    size_bytes   INTEGER NOT NULL,
    data         BYTEA NOT NULL,
    kind         VARCHAR(40) NOT NULL DEFAULT 'competition_banner',
    uploaded_by  UUID NULL,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS competition.cms_pages (
    id         VARCHAR(40) PRIMARY KEY,
    content    JSONB NOT NULL DEFAULT '{}'::jsonb,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- -----------------------------------------------------------------------------
-- 6. Plan catalog seed (Enterprise values are defaults; negotiated per subscription)
-- -----------------------------------------------------------------------------
INSERT INTO competition.organizer_plans (id, name, hours_per_cycle, max_event_hours, cpu, memory_mb, storage_gb, instances, negotiable, features) VALUES
  ('basic',      'Basic',      10,  10,  4,  4096,  20,  10, FALSE, '["Up to 300 players / event","2 waves / event"]'),
  ('pro',        'Pro',        50,  50,  8,  8192,  50,  25, FALSE, '["Up to 3,000 players / event","10 waves / event","Anti-cheat","Discord webhooks","Custom mail","Data export"]'),
  ('enterprise', 'Enterprise', 100, 100, 16, 32768, 200, 100, TRUE, '["Custom player limits","Unlimited waves","Anti-cheat","Webhooks","Custom mail","Data export","Custom themes","IP restriction"]')
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name, hours_per_cycle = EXCLUDED.hours_per_cycle, max_event_hours = EXCLUDED.max_event_hours,
  cpu = EXCLUDED.cpu, memory_mb = EXCLUDED.memory_mb, storage_gb = EXCLUDED.storage_gb, instances = EXCLUDED.instances,
  negotiable = EXCLUDED.negotiable, features = EXCLUDED.features, updated_at = NOW();

COMMIT;
