-- =============================================================================
-- Migration: 000007_participant_auth_sessions.up.sql
-- Description:
--   1. Email OTP challenge records for participant registration (resend reuses
--      the active OTP; attempts/cooldown are stored on the record).
--   2. Sliding refresh-token sessions, one active session per participant and
--      browser device, with device name and last-used metadata.
--   3. Linked Google/GitHub OAuth identities for participants.
-- Database: exoquest_competition
-- =============================================================================

CREATE TABLE IF NOT EXISTS competition.participant_email_otps (
    id                        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    participant_id            UUID NOT NULL REFERENCES competition.participants(id) ON DELETE CASCADE,
    identity_id               UUID NOT NULL REFERENCES competition.participant_identities(id) ON DELETE CASCADE,
    email                     CITEXT NOT NULL,
    purpose                   VARCHAR(24) NOT NULL DEFAULT 'registration' CHECK (purpose IN ('registration')),
    code_salt                 TEXT NOT NULL,
    code_hash                 TEXT NOT NULL,
    expires_at                TIMESTAMPTZ NOT NULL,
    consumed_at               TIMESTAMPTZ NULL,
    attempt_window_started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    failed_attempts           INTEGER NOT NULL DEFAULT 0 CHECK (failed_attempts >= 0),
    locked_until              TIMESTAMPTZ NULL,
    created_at                TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at                TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_participant_email_otps_active_identity
    ON competition.participant_email_otps (identity_id)
    WHERE consumed_at IS NULL AND purpose = 'registration';

CREATE INDEX IF NOT EXISTS idx_participant_email_otps_email
    ON competition.participant_email_otps (email, created_at DESC);

CREATE TABLE IF NOT EXISTS competition.participant_sessions (
    id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    participant_id     UUID NOT NULL REFERENCES competition.participants(id) ON DELETE CASCADE,
    identity_id        UUID NOT NULL REFERENCES competition.participant_identities(id) ON DELETE CASCADE,
    device_id          UUID NOT NULL,
    device_name        VARCHAR(160) NOT NULL DEFAULT 'Unknown device',
    user_agent         TEXT NULL,
    ip_address         TEXT NULL,
    refresh_token_hash TEXT NOT NULL UNIQUE,
    expires_at         TIMESTAMPTZ NOT NULL,
    last_used_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    revoked_at         TIMESTAMPTZ NULL,
    created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_participant_sessions_active_device
    ON competition.participant_sessions (participant_id, device_id)
    WHERE revoked_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_participant_sessions_refresh_lookup
    ON competition.participant_sessions (refresh_token_hash)
    WHERE revoked_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_participant_sessions_participant_last_used
    ON competition.participant_sessions (participant_id, last_used_at DESC);

CREATE TABLE IF NOT EXISTS competition.participant_oauth_identities (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    participant_id   UUID NOT NULL REFERENCES competition.participants(id) ON DELETE CASCADE,
    identity_id      UUID NOT NULL REFERENCES competition.participant_identities(id) ON DELETE CASCADE,
    provider         VARCHAR(24) NOT NULL CHECK (provider IN ('google', 'github')),
    provider_user_id VARCHAR(255) NOT NULL,
    email            CITEXT NULL,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (provider, provider_user_id)
);

CREATE INDEX IF NOT EXISTS idx_participant_oauth_identities_participant
    ON competition.participant_oauth_identities (participant_id);

DROP TRIGGER IF EXISTS trg_set_updated_at ON competition.participant_email_otps;
CREATE TRIGGER trg_set_updated_at
    BEFORE UPDATE ON competition.participant_email_otps
    FOR EACH ROW EXECUTE FUNCTION competition.set_updated_at();

DROP TRIGGER IF EXISTS trg_set_updated_at ON competition.participant_sessions;
CREATE TRIGGER trg_set_updated_at
    BEFORE UPDATE ON competition.participant_sessions
    FOR EACH ROW EXECUTE FUNCTION competition.set_updated_at();

DROP TRIGGER IF EXISTS trg_set_updated_at ON competition.participant_oauth_identities;
CREATE TRIGGER trg_set_updated_at
    BEFORE UPDATE ON competition.participant_oauth_identities
    FOR EACH ROW EXECUTE FUNCTION competition.set_updated_at();
