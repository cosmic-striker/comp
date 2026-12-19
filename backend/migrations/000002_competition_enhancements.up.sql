-- =============================================================================
-- Migration: 000002_competition_enhancements.up.sql
-- Description: Indexes, invariant checks, columns alignment, and updated_at triggers
--              strictly conforming to exoquest_database_schema_report.md
-- Database: exoquest_competition
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Indexing Strategy - Section 13
-- -----------------------------------------------------------------------------
-- Partial unique index on core_user_id (OAuth ExoQuest players)
CREATE UNIQUE INDEX IF NOT EXISTS idx_comp_part_identities_core_user 
    ON competition.participant_identities(core_user_id) 
    WHERE core_user_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_comp_reg_comp_status 
    ON competition.registrations(competition_id, status);

-- -----------------------------------------------------------------------------
-- 2. Competitions Constraints - Section 6.5
-- -----------------------------------------------------------------------------
ALTER TABLE competition.competitions DROP CONSTRAINT IF EXISTS chk_comp_team_sizes;
ALTER TABLE competition.competitions 
    ADD CONSTRAINT chk_comp_team_sizes 
    CHECK (team_min_size IS NULL OR (team_min_size >= 1 AND (team_max_size IS NULL OR team_max_size >= team_min_size)));

ALTER TABLE competition.competitions DROP CONSTRAINT IF EXISTS chk_comp_reg_dates;
ALTER TABLE competition.competitions 
    ADD CONSTRAINT chk_comp_reg_dates 
    CHECK (registration_closes_at IS NULL OR registration_opens_at IS NULL OR registration_closes_at >= registration_opens_at);

-- -----------------------------------------------------------------------------
-- 3. Column Alignments & Extensions
-- -----------------------------------------------------------------------------
-- Registrations (Section 6.9)
ALTER TABLE competition.registrations ADD COLUMN IF NOT EXISTS approved_at TIMESTAMPTZ NULL;
ALTER TABLE competition.registrations ADD COLUMN IF NOT EXISTS approved_by UUID NULL;
ALTER TABLE competition.registrations ADD COLUMN IF NOT EXISTS custom_answers JSONB NOT NULL DEFAULT '{}'::jsonb;
UPDATE competition.registrations SET custom_answers = custom_responses WHERE custom_answers = '{}'::jsonb AND custom_responses <> '{}'::jsonb;

-- Submissions Telemetry & Code (Section 6.13.1)
ALTER TABLE competition.submissions ADD COLUMN IF NOT EXISTS result_code VARCHAR(32) NOT NULL DEFAULT 'CORRECT';
ALTER TABLE competition.submissions ADD COLUMN IF NOT EXISTS source_ip_hash TEXT NULL;

-- Challenge Waves Alignment (Section 6.12.1)
ALTER TABLE competition.waves ADD COLUMN IF NOT EXISTS name VARCHAR(120) NULL;
UPDATE competition.waves SET name = title WHERE name IS NULL;
ALTER TABLE competition.waves ADD COLUMN IF NOT EXISTS publish_at TIMESTAMPTZ NULL;
UPDATE competition.waves SET publish_at = release_at WHERE publish_at IS NULL;
ALTER TABLE competition.waves ADD COLUMN IF NOT EXISTS status VARCHAR(20) NOT NULL DEFAULT 'published' CHECK (status IN ('draft', 'scheduled', 'published', 'cancelled'));
ALTER TABLE competition.waves ADD COLUMN IF NOT EXISTS published_at TIMESTAMPTZ NULL;
ALTER TABLE competition.waves ADD COLUMN IF NOT EXISTS created_by UUID NULL;

-- Challenge Versions Extended Config (Section 6.11.2)
ALTER TABLE competition.challenge_versions ADD COLUMN IF NOT EXISTS flag_validation_config JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE competition.challenge_versions ADD COLUMN IF NOT EXISTS runtime_config JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE competition.challenge_versions ADD COLUMN IF NOT EXISTS resource_manifest JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE competition.challenge_versions ADD COLUMN IF NOT EXISTS created_by UUID NULL;

-- Challenge Flags Extended Metadata (Section 6.11.3)
ALTER TABLE competition.challenge_flags ADD COLUMN IF NOT EXISTS challenge_version_id UUID NULL REFERENCES competition.challenge_versions(id) ON DELETE CASCADE;
ALTER TABLE competition.challenge_flags ADD COLUMN IF NOT EXISTS flag_label VARCHAR(100) NULL DEFAULT 'Main Flag';
ALTER TABLE competition.challenge_flags ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE;

-- Challenge Hints Penalty Alignment (Section 6.11.5)
ALTER TABLE competition.challenge_hints ADD COLUMN IF NOT EXISTS point_penalty INTEGER NOT NULL DEFAULT 0;
UPDATE competition.challenge_hints SET point_penalty = point_cost WHERE point_penalty = 0 AND point_cost > 0;

-- -----------------------------------------------------------------------------
-- 4. Automatic updated_at Trigger Function
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION competition.set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DO $$
DECLARE
    tbl RECORD;
BEGIN
    FOR tbl IN
        SELECT table_schema, table_name
        FROM information_schema.columns
        WHERE column_name = 'updated_at'
          AND table_schema = 'competition'
    LOOP
        EXECUTE format('DROP TRIGGER IF EXISTS trg_set_updated_at ON %I.%I;', tbl.table_schema, tbl.table_name);
        EXECUTE format('CREATE TRIGGER trg_set_updated_at BEFORE UPDATE ON %I.%I FOR EACH ROW EXECUTE FUNCTION competition.set_updated_at();', tbl.table_schema, tbl.table_name);
    END LOOP;
END;
$$;
