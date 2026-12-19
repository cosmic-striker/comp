-- =============================================================================
-- Migration: 000004_add_missing_competition_tables.up.sql
-- Description: Define tables that application code uses but that no migration created
--              (audit finding T-1). Definitions are IDENTICAL to the hand-created tables found
--              by read-only introspection of the live exoquest_competition database
--              (2026-11-13), so fresh databases match existing ones:
--                - competition.organizer_credentials  (organizer / warden / moderator login)
--                - competition.issues                 (staff issue tracker)
--                - competition.cheat_logs             (anti-cheat events)
--              Constraints and indexes that were missing live are added in 000005.
-- Database: exoquest_competition
-- =============================================================================

CREATE TABLE IF NOT EXISTS competition.organizer_credentials (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    competition_id UUID NOT NULL REFERENCES competition.competitions(id) ON DELETE CASCADE,
    username VARCHAR(100) NOT NULL,
    email VARCHAR(255) NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    role VARCHAR(32) NOT NULL DEFAULT 'organizer',
    -- SECURITY NOTE (audit S-8): stored and compared in plaintext by current code; should be hashed.
    one_time_login_token VARCHAR(255) NULL,
    token_expires_at TIMESTAMPTZ NULL,
    status VARCHAR(32) NOT NULL DEFAULT 'active',
    must_change_password BOOLEAN NOT NULL DEFAULT TRUE,
    password_changed_at TIMESTAMPTZ NULL,
    last_login_at TIMESTAMPTZ NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS competition.issues (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    competition_id UUID NOT NULL REFERENCES competition.competitions(id) ON DELETE CASCADE,
    reported_by VARCHAR(100) NOT NULL,
    role VARCHAR(32) NOT NULL DEFAULT 'moderator',
    title VARCHAR(255) NOT NULL,
    description TEXT NOT NULL,
    category VARCHAR(64) NOT NULL DEFAULT 'other',
    severity VARCHAR(32) NOT NULL DEFAULT 'medium',
    status VARCHAR(32) NOT NULL DEFAULT 'open',
    resolution TEXT NULL,
    resolved_by VARCHAR(100) NULL,
    replied_by VARCHAR(100) NULL,
    -- Scanned into a non-pointer bool by the Config backend: must never be NULL.
    escalated_to_warden BOOLEAN NOT NULL DEFAULT FALSE,
    escalated_at TIMESTAMPTZ NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 000003_organizer_console already creates competition.issues with an earlier
-- column set, so CREATE TABLE IF NOT EXISTS above is a no-op on a clean install.
-- Add the columns introduced here so the staff issue tracker works on both fresh
-- and upgraded databases.
ALTER TABLE competition.issues
    ADD COLUMN IF NOT EXISTS replied_by VARCHAR(100) NULL,
    ADD COLUMN IF NOT EXISTS escalated_to_warden BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS escalated_at TIMESTAMPTZ NULL;

-- user_id / team_id are text: readers use COALESCE(user_id, '') which fails on UUID.
-- challenge_id has no FK on purpose so cheat events are kept even if a challenge is removed.
CREATE TABLE IF NOT EXISTS competition.cheat_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    competition_id UUID NOT NULL REFERENCES competition.competitions(id) ON DELETE CASCADE,
    challenge_id UUID NULL,
    challenge_title VARCHAR(255) NULL,
    user_id VARCHAR(100) NULL,
    username VARCHAR(100) NULL,
    team_id VARCHAR(100) NULL,
    team_name VARCHAR(100) NULL,
    reason VARCHAR(100) NOT NULL,
    severity VARCHAR(32) NOT NULL DEFAULT 'high',
    details TEXT NULL,
    -- SECURITY NOTE (audit S-9): holds the submitted flag string; restrict to staff readers.
    flag TEXT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
