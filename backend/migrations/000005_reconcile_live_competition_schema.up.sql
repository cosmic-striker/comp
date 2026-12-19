-- =============================================================================
-- Migration: 000005_reconcile_live_competition_schema.up.sql
-- Description: Bring the migrations in line with the live exoquest_competition schema, which was
--   changed by hand (found by read-only introspection, 2026-11-13; production confirmed identical):
--   1. competition.competitions: 31 columns the code uses, nullable created_by, status VARCHAR(32)
--      and the live status lifecycle.
--   2. organizer_credentials: UNIQUE (competition_id, username), required by the approval upsert
--      (ON CONFLICT (competition_id, username)) but missing live, so approvals failed to store
--      organizer credentials there. Added only when no duplicates exist.
--   3. Indexes for the issues / cheat_logs / organizer login lookups.
--   4. competition.site_content: CMS content for the public competitions page (Admin phase D).
--   Every statement is idempotent; on the live database the column additions are no-ops.
-- Database: exoquest_competition
-- =============================================================================

-- 1. competitions -------------------------------------------------------------
ALTER TABLE competition.competitions ALTER COLUMN status TYPE VARCHAR(32);
ALTER TABLE competition.competitions ALTER COLUMN created_by DROP NOT NULL;

ALTER TABLE competition.competitions
    ADD COLUMN IF NOT EXISTS plan VARCHAR(32) DEFAULT 'pro',
    ADD COLUMN IF NOT EXISTS rules TEXT DEFAULT '',
    ADD COLUMN IF NOT EXISTS dynamic_scoring BOOLEAN DEFAULT TRUE,
    ADD COLUMN IF NOT EXISTS scoreboard_frozen BOOLEAN DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS max_waves INTEGER DEFAULT 10,
    ADD COLUMN IF NOT EXISTS max_instances INTEGER DEFAULT 25,
    ADD COLUMN IF NOT EXISTS cheat_detection_enabled BOOLEAN DEFAULT TRUE,
    ADD COLUMN IF NOT EXISTS webhook_enabled BOOLEAN DEFAULT TRUE,
    ADD COLUMN IF NOT EXISTS data_export_enabled BOOLEAN DEFAULT TRUE,
    ADD COLUMN IF NOT EXISTS mail_service_enabled BOOLEAN DEFAULT TRUE,
    ADD COLUMN IF NOT EXISTS custom_theme_access BOOLEAN DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS ip_restriction_enabled BOOLEAN DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS initial_challenge_points INTEGER DEFAULT 500,
    ADD COLUMN IF NOT EXISTS min_challenge_points INTEGER DEFAULT 100,
    ADD COLUMN IF NOT EXISTS decay_limit INTEGER DEFAULT 20,
    ADD COLUMN IF NOT EXISTS default_instance_ttl INTEGER DEFAULT 10,
    ADD COLUMN IF NOT EXISTS max_instance_renews INTEGER DEFAULT 3,
    ADD COLUMN IF NOT EXISTS max_concurrent_instances INTEGER DEFAULT 50,
    ADD COLUMN IF NOT EXISTS scoreboard_visibility VARCHAR(32) DEFAULT 'public',
    ADD COLUMN IF NOT EXISTS tags TEXT[] DEFAULT '{}'::text[],
    ADD COLUMN IF NOT EXISTS approval_status VARCHAR(32) DEFAULT 'approved',
    ADD COLUMN IF NOT EXISTS rejection_reason TEXT DEFAULT '',
    ADD COLUMN IF NOT EXISTS warden_id VARCHAR(100) DEFAULT '',
    ADD COLUMN IF NOT EXISTS warden_email VARCHAR(255) DEFAULT '',
    ADD COLUMN IF NOT EXISTS organizer_name VARCHAR(255) DEFAULT '',
    ADD COLUMN IF NOT EXISTS organizer_email VARCHAR(255) DEFAULT '',
    ADD COLUMN IF NOT EXISTS organization VARCHAR(255) DEFAULT '',
    ADD COLUMN IF NOT EXISTS contact_phone VARCHAR(50) DEFAULT '',
    ADD COLUMN IF NOT EXISTS email_verified BOOLEAN DEFAULT TRUE,
    ADD COLUMN IF NOT EXISTS email_verification_token VARCHAR(255),
    ADD COLUMN IF NOT EXISTS token_expires_at TIMESTAMPTZ;

-- Live lifecycle (host request -> email verification -> admin approval -> run).
-- NOTE: both 'active' and 'live' are accepted live; unifying them is a separate code change.
-- 000003_organizer_console added a narrower chk_comp_status constraint as well;
-- drop it so it cannot reject 'pending_email_verification' / 'pending_approval' / 'active'.
ALTER TABLE competition.competitions DROP CONSTRAINT IF EXISTS chk_comp_status;
ALTER TABLE competition.competitions DROP CONSTRAINT IF EXISTS competitions_status_check;
ALTER TABLE competition.competitions ADD CONSTRAINT competitions_status_check CHECK (status IN (
    'draft', 'pending_email_verification', 'pending_approval', 'published', 'registration_open',
    'active', 'live', 'ended', 'archived', 'rejected', 'trashed'));

-- 2. organizer_credentials uniqueness (guarded against existing duplicates) -----------
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'uq_comp_org_cred_comp_username') THEN
        RETURN;
    END IF;
    IF EXISTS (SELECT 1 FROM competition.organizer_credentials GROUP BY competition_id, username HAVING COUNT(*) > 1) THEN
        RAISE WARNING 'organizer_credentials has duplicate (competition_id, username) rows; resolve them, then re-run 000005 to add the UNIQUE constraint';
        RETURN;
    END IF;
    ALTER TABLE competition.organizer_credentials
        ADD CONSTRAINT uq_comp_org_cred_comp_username UNIQUE (competition_id, username);
END $$;

-- 3. indexes ------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_comp_org_cred_lower_username ON competition.organizer_credentials (LOWER(username));
CREATE INDEX IF NOT EXISTS idx_comp_org_cred_lower_email ON competition.organizer_credentials (LOWER(email));
CREATE INDEX IF NOT EXISTS idx_comp_org_cred_login_token ON competition.organizer_credentials (one_time_login_token)
    WHERE one_time_login_token IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_comp_issues_comp_created ON competition.issues (competition_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_comp_issues_comp_status ON competition.issues (competition_id, status);
CREATE INDEX IF NOT EXISTS idx_comp_cheat_logs_comp_created ON competition.cheat_logs (competition_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_comp_competitions_approval ON competition.competitions (approval_status, created_at DESC);

-- 4. CMS content for the public competitions page --------------------------------------
CREATE TABLE IF NOT EXISTS competition.site_content (
    key VARCHAR(64) PRIMARY KEY,
    content JSONB NOT NULL DEFAULT '{}'::jsonb,
    updated_by VARCHAR(100) NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
