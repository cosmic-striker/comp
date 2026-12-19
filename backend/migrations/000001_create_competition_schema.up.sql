-- =============================================================================
-- Migration: 000001_create_competition_schema.up.sql
-- Description: Isolated Competition Platform Schema (Organizers, Competitions, Teams, Waves, Solves, Outbox)
-- Database: exoquest_competition (Dedicated Docker VPS / Isolated Pool)
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "citext";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE SCHEMA IF NOT EXISTS competition;

-- -----------------------------------------------------------------------------
-- 1. Organizers & Workspace Memberships
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS competition.organizers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(160) NOT NULL,
    slug VARCHAR(100) UNIQUE NOT NULL,
    description TEXT NULL,
    contact_email CITEXT NOT NULL,
    website_url TEXT NULL,
    verification_status VARCHAR(24) NOT NULL DEFAULT 'pending' CHECK (verification_status IN ('pending', 'verified', 'rejected')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS competition.organizer_members (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organizer_id UUID NOT NULL REFERENCES competition.organizers(id) ON DELETE CASCADE,
    core_user_id UUID NOT NULL, -- External soft reference to core.users.id
    membership_role VARCHAR(32) NOT NULL DEFAULT 'member' CHECK (membership_role IN ('owner', 'manager', 'member')),
    status VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('invited', 'active', 'suspended')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (organizer_id, core_user_id)
);

-- -----------------------------------------------------------------------------
-- 2. Competitions (e.g. onectf, trialctf) with Logical Partitioning
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS competition.competitions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organizer_id UUID NULL REFERENCES competition.organizers(id) ON DELETE SET NULL,
    ownership_type VARCHAR(20) NOT NULL DEFAULT 'external' CHECK (ownership_type IN ('exoquest', 'external')),
    title VARCHAR(200) NOT NULL,
    slug VARCHAR(120) UNIQUE NOT NULL,
    description TEXT NULL,
    short_description VARCHAR(500) NULL,
    logo_url TEXT NULL,
    banner_url TEXT NULL,
    primary_domain VARCHAR(255) UNIQUE NOT NULL,
    status VARCHAR(24) NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'registration_open', 'live', 'ended', 'archived', 'trashed')),
    participation_mode VARCHAR(16) NOT NULL DEFAULT 'team' CHECK (participation_mode IN ('individual', 'team')),
    team_min_size SMALLINT NULL DEFAULT 1,
    team_max_size SMALLINT NULL DEFAULT 4,
    registration_opens_at TIMESTAMPTZ NULL,
    registration_closes_at TIMESTAMPTZ NULL,
    starts_at TIMESTAMPTZ NOT NULL,
    ends_at TIMESTAMPTZ NOT NULL,
    timezone VARCHAR(64) NOT NULL DEFAULT 'UTC',
    is_public BOOLEAN NOT NULL DEFAULT TRUE,
    requires_approval BOOLEAN NOT NULL DEFAULT FALSE,
    created_by UUID NOT NULL, -- External soft reference to host core.users.id
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_comp_dates CHECK (ends_at > starts_at)
);

CREATE INDEX IF NOT EXISTS idx_competitions_status_starts ON competition.competitions(status, starts_at);
CREATE INDEX IF NOT EXISTS idx_competitions_slug ON competition.competitions(slug);
CREATE INDEX IF NOT EXISTS idx_competitions_domain ON competition.competitions(primary_domain);

CREATE TABLE IF NOT EXISTS competition.competition_settings (
    competition_id UUID PRIMARY KEY REFERENCES competition.competitions(id) ON DELETE CASCADE,
    allow_late_registration BOOLEAN NOT NULL DEFAULT FALSE,
    allow_spectators BOOLEAN NOT NULL DEFAULT TRUE,
    show_scoreboard BOOLEAN NOT NULL DEFAULT TRUE,
    scoreboard_visibility VARCHAR(20) NOT NULL DEFAULT 'public' CHECK (scoreboard_visibility IN ('public', 'participants', 'hidden')),
    registration_fields JSONB NOT NULL DEFAULT '[]'::jsonb,
    rules_markdown TEXT NULL,
    terms_markdown TEXT NULL,
    branding_config JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS competition.competition_staff (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    competition_id UUID NOT NULL REFERENCES competition.competitions(id) ON DELETE CASCADE,
    core_user_id UUID NOT NULL, -- Soft reference to core user
    role VARCHAR(24) NOT NULL CHECK (role IN ('organizer', 'warden', 'event_moderator')),
    status VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('invited', 'active', 'suspended', 'removed')),
    assigned_by UUID NOT NULL,
    assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (competition_id, core_user_id, role)
);

-- -----------------------------------------------------------------------------
-- 3. Participants & Identities (OAuth 2.0 vs Local Guest)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS competition.participants (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    full_name VARCHAR(160) NOT NULL,
    display_name VARCHAR(80) NULL,
    country_code CHAR(2) NOT NULL DEFAULT 'US',
    profile_image_url TEXT NULL,
    institution VARCHAR(180) NULL,
    phone_number VARCHAR(32) NULL,
    social_links JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS competition.participant_identities (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    participant_id UUID NOT NULL REFERENCES competition.participants(id) ON DELETE CASCADE,
    identity_type VARCHAR(20) NOT NULL CHECK (identity_type IN ('exoquest', 'standalone')),
    core_user_id UUID NULL, -- Soft reference for OAuth users
    username CITEXT UNIQUE NOT NULL,
    email CITEXT UNIQUE NOT NULL,
    password_hash TEXT NULL,
    email_verified_at TIMESTAMPTZ NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('pending_verification', 'active', 'suspended', 'disabled')),
    last_login_at TIMESTAMPTZ NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS competition.participant_email_verifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email CITEXT NOT NULL,
    token_hash TEXT UNIQUE NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    used_at TIMESTAMPTZ NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- -----------------------------------------------------------------------------
-- 4. Registrations & Teams
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS competition.registrations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    competition_id UUID NOT NULL REFERENCES competition.competitions(id) ON DELETE CASCADE,
    participant_id UUID NOT NULL REFERENCES competition.participants(id) ON DELETE CASCADE,
    registration_type VARCHAR(16) NOT NULL DEFAULT 'individual' CHECK (registration_type IN ('individual', 'team')),
    status VARCHAR(20) NOT NULL DEFAULT 'confirmed' CHECK (status IN ('pending', 'confirmed', 'rejected', 'disqualified')),
    custom_responses JSONB NOT NULL DEFAULT '{}'::jsonb,
    registered_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (competition_id, participant_id)
);

CREATE INDEX IF NOT EXISTS idx_comp_reg_comp_part ON competition.registrations(competition_id, participant_id);

CREATE TABLE IF NOT EXISTS competition.teams (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    competition_id UUID NOT NULL REFERENCES competition.competitions(id) ON DELETE CASCADE,
    team_name VARCHAR(100) NOT NULL,
    slug VARCHAR(120) NOT NULL,
    join_code_hash TEXT NOT NULL,
    created_by_registration_id UUID NOT NULL REFERENCES competition.registrations(id) ON DELETE RESTRICT,
    status VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'disqualified', 'disbanded')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (competition_id, team_name),
    UNIQUE (competition_id, slug)
);

CREATE TABLE IF NOT EXISTS competition.team_members (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    team_id UUID NOT NULL REFERENCES competition.teams(id) ON DELETE CASCADE,
    registration_id UUID NOT NULL REFERENCES competition.registrations(id) ON DELETE CASCADE,
    role VARCHAR(20) NOT NULL DEFAULT 'member' CHECK (role IN ('captain', 'member')),
    joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (team_id, registration_id)
);

CREATE TABLE IF NOT EXISTS competition.team_invitations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    team_id UUID NOT NULL REFERENCES competition.teams(id) ON DELETE CASCADE,
    invitation_code_hash TEXT UNIQUE NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    used_at TIMESTAMPTZ NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- -----------------------------------------------------------------------------
-- 5. Competition Challenges & Waves
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS competition.challenges (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    competition_id UUID NOT NULL REFERENCES competition.competitions(id) ON DELETE CASCADE,
    slug VARCHAR(160) NOT NULL,
    title VARCHAR(180) NOT NULL,
    category VARCHAR(80) NOT NULL,
    display_order INTEGER NOT NULL DEFAULT 0,
    status VARCHAR(24) NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'ACTIVE', 'HIDDEN', 'REMOVED')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (competition_id, slug)
);

CREATE INDEX IF NOT EXISTS idx_comp_chal_comp_order ON competition.challenges(competition_id, status, display_order);

CREATE TABLE IF NOT EXISTS competition.challenge_versions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    challenge_id UUID NOT NULL REFERENCES competition.challenges(id) ON DELETE CASCADE,
    version_number INTEGER NOT NULL DEFAULT 1,
    description_markdown TEXT NOT NULL,
    difficulty VARCHAR(20) NOT NULL CHECK (difficulty IN ('EASY', 'MEDIUM', 'HARD', 'INSANE')),
    base_points INTEGER NOT NULL DEFAULT 100,
    dynamic_scoring_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    minimum_points INTEGER NOT NULL DEFAULT 50,
    decay_rate INTEGER NOT NULL DEFAULT 20,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (challenge_id, version_number)
);

CREATE TABLE IF NOT EXISTS competition.challenge_flags (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    challenge_id UUID NOT NULL REFERENCES competition.challenges(id) ON DELETE CASCADE,
    flag_type VARCHAR(20) NOT NULL DEFAULT 'STATIC' CHECK (flag_type IN ('STATIC', 'REGEX')),
    flag_hash TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS competition.challenge_resources (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    challenge_id UUID NOT NULL REFERENCES competition.challenges(id) ON DELETE CASCADE,
    display_name VARCHAR(200) NOT NULL,
    resource_type VARCHAR(30) NOT NULL CHECK (resource_type IN ('ATTACHMENT', 'LINK')),
    storage_key TEXT NULL,
    external_url TEXT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS competition.challenge_hints (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    challenge_id UUID NOT NULL REFERENCES competition.challenges(id) ON DELETE CASCADE,
    hint_order INTEGER NOT NULL,
    content_markdown TEXT NOT NULL,
    point_cost INTEGER NOT NULL DEFAULT 0,
    UNIQUE (challenge_id, hint_order)
);

CREATE TABLE IF NOT EXISTS competition.challenge_runtime (
    challenge_id UUID PRIMARY KEY REFERENCES competition.challenges(id) ON DELETE CASCADE,
    image_uri TEXT NOT NULL,
    container_port INTEGER NOT NULL DEFAULT 80,
    cpu_limit NUMERIC NOT NULL DEFAULT 0.5,
    memory_limit_bytes BIGINT NOT NULL DEFAULT 268435456,
    ttl_seconds INTEGER NOT NULL DEFAULT 1800,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS competition.waves (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    competition_id UUID NOT NULL REFERENCES competition.competitions(id) ON DELETE CASCADE,
    wave_number INTEGER NOT NULL,
    title VARCHAR(120) NOT NULL,
    release_at TIMESTAMPTZ NOT NULL,
    is_published BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (competition_id, wave_number)
);

CREATE INDEX IF NOT EXISTS idx_comp_waves_release ON competition.waves(competition_id, release_at);

CREATE TABLE IF NOT EXISTS competition.wave_challenges (
    wave_id UUID NOT NULL REFERENCES competition.waves(id) ON DELETE CASCADE,
    challenge_id UUID NOT NULL REFERENCES competition.challenges(id) ON DELETE CASCADE,
    PRIMARY KEY (wave_id, challenge_id)
);

-- -----------------------------------------------------------------------------
-- 6. Submissions, Solves, Score Events, Leaderboards
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS competition.submissions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    competition_id UUID NOT NULL REFERENCES competition.competitions(id) ON DELETE CASCADE,
    challenge_id UUID NOT NULL REFERENCES competition.challenges(id) ON DELETE CASCADE,
    registration_id UUID NOT NULL REFERENCES competition.registrations(id) ON DELETE CASCADE,
    team_id UUID NULL REFERENCES competition.teams(id) ON DELETE CASCADE,
    submitted_flag_hash TEXT NOT NULL,
    is_correct BOOLEAN NOT NULL,
    submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_comp_sub_comp_chal ON competition.submissions(competition_id, challenge_id, submitted_at DESC);
CREATE INDEX IF NOT EXISTS idx_comp_sub_reg ON competition.submissions(registration_id, submitted_at DESC);

CREATE TABLE IF NOT EXISTS competition.solves (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    competition_id UUID NOT NULL REFERENCES competition.competitions(id) ON DELETE CASCADE,
    challenge_id UUID NOT NULL REFERENCES competition.challenges(id) ON DELETE CASCADE,
    registration_id UUID NOT NULL REFERENCES competition.registrations(id) ON DELETE CASCADE,
    team_id UUID NULL REFERENCES competition.teams(id) ON DELETE CASCADE,
    submission_id UUID NOT NULL REFERENCES competition.submissions(id) ON DELETE CASCADE,
    points_awarded INTEGER NOT NULL DEFAULT 0,
    is_first_blood BOOLEAN NOT NULL DEFAULT FALSE,
    solved_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (challenge_id, registration_id)
);

CREATE TABLE IF NOT EXISTS competition.score_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    competition_id UUID NOT NULL REFERENCES competition.competitions(id) ON DELETE CASCADE,
    registration_id UUID NOT NULL REFERENCES competition.registrations(id) ON DELETE CASCADE,
    team_id UUID NULL REFERENCES competition.teams(id) ON DELETE CASCADE,
    source_type VARCHAR(40) NOT NULL CHECK (source_type IN ('SOLVE', 'HINT_PENALTY', 'MANUAL_ADJUSTMENT', 'FIRST_BLOOD_BONUS')),
    source_id UUID NULL,
    points_delta INTEGER NOT NULL,
    reason VARCHAR(120) NOT NULL,
    created_by UUID NULL,
    idempotency_key VARCHAR(160) UNIQUE NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_comp_score_events ON competition.score_events(competition_id, created_at);

CREATE TABLE IF NOT EXISTS competition.leaderboard_snapshots (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    competition_id UUID NOT NULL REFERENCES competition.competitions(id) ON DELETE CASCADE,
    snapshot_timestamp TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    rankings JSONB NOT NULL DEFAULT '[]'::jsonb
);

CREATE TABLE IF NOT EXISTS competition.challenge_instances (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    competition_id UUID NOT NULL REFERENCES competition.competitions(id) ON DELETE CASCADE,
    challenge_id UUID NOT NULL REFERENCES competition.challenges(id) ON DELETE CASCADE,
    registration_id UUID NOT NULL REFERENCES competition.registrations(id) ON DELETE CASCADE,
    runtime_provider VARCHAR(40) NOT NULL DEFAULT 'DOCKER',
    provider_instance_id TEXT NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'running',
    endpoint TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at TIMESTAMPTZ NOT NULL,
    terminated_at TIMESTAMPTZ NULL,
    last_health_check_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- -----------------------------------------------------------------------------
-- 7. Announcements & Event Moderation
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS competition.announcements (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    competition_id UUID NOT NULL REFERENCES competition.competitions(id) ON DELETE CASCADE,
    title VARCHAR(200) NOT NULL,
    body_markdown TEXT NOT NULL,
    visibility VARCHAR(20) NOT NULL DEFAULT 'public' CHECK (visibility IN ('public', 'participants')),
    published_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_by UUID NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS competition.moderation_actions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    competition_id UUID NOT NULL REFERENCES competition.competitions(id) ON DELETE CASCADE,
    registration_id UUID NOT NULL REFERENCES competition.registrations(id) ON DELETE CASCADE,
    action_type VARCHAR(20) NOT NULL CHECK (action_type IN ('warn', 'mute', 'disqualify', 'ban')),
    reason TEXT NOT NULL,
    duration_until TIMESTAMPTZ NULL,
    created_by UUID NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- -----------------------------------------------------------------------------
-- 8. Transactional Event Outbox (Webhook synchronization to Core DB before teardown)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS competition.outbox_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    competition_id UUID NOT NULL REFERENCES competition.competitions(id) ON DELETE CASCADE,
    event_type VARCHAR(60) NOT NULL CHECK (event_type IN ('COMPETITION_FINALIZED', 'USER_XP_SYNC', 'CHALLENGE_DONATION')),
    payload JSONB NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'DISPATCHED', 'DELIVERED', 'FAILED')),
    attempts INTEGER NOT NULL DEFAULT 0,
    last_error TEXT NULL,
    dispatched_at TIMESTAMPTZ NULL,
    delivered_at TIMESTAMPTZ NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_comp_outbox_status ON competition.outbox_events(status, created_at);
