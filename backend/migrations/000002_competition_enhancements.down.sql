-- =============================================================================
-- Migration: 000002_competition_enhancements.down.sql
-- Description: Rollback competition enhancements
-- Database: exoquest_competition
-- =============================================================================

DROP FUNCTION IF EXISTS competition.set_updated_at() CASCADE;

ALTER TABLE competition.challenge_hints DROP COLUMN IF EXISTS point_penalty;
ALTER TABLE competition.challenge_flags DROP COLUMN IF EXISTS is_active;
ALTER TABLE competition.challenge_flags DROP COLUMN IF EXISTS flag_label;
ALTER TABLE competition.challenge_flags DROP COLUMN IF EXISTS challenge_version_id;

ALTER TABLE competition.challenge_versions DROP COLUMN IF EXISTS created_by;
ALTER TABLE competition.challenge_versions DROP COLUMN IF EXISTS resource_manifest;
ALTER TABLE competition.challenge_versions DROP COLUMN IF EXISTS runtime_config;
ALTER TABLE competition.challenge_versions DROP COLUMN IF EXISTS flag_validation_config;

ALTER TABLE competition.waves DROP COLUMN IF EXISTS created_by;
ALTER TABLE competition.waves DROP COLUMN IF EXISTS published_at;
ALTER TABLE competition.waves DROP COLUMN IF EXISTS status;
ALTER TABLE competition.waves DROP COLUMN IF EXISTS publish_at;
ALTER TABLE competition.waves DROP COLUMN IF EXISTS name;

ALTER TABLE competition.submissions DROP COLUMN IF EXISTS source_ip_hash;
ALTER TABLE competition.submissions DROP COLUMN IF EXISTS result_code;

ALTER TABLE competition.registrations DROP COLUMN IF EXISTS custom_answers;
ALTER TABLE competition.registrations DROP COLUMN IF EXISTS approved_by;
ALTER TABLE competition.registrations DROP COLUMN IF EXISTS approved_at;

ALTER TABLE competition.competitions DROP CONSTRAINT IF EXISTS chk_comp_reg_dates;
ALTER TABLE competition.competitions DROP CONSTRAINT IF EXISTS chk_comp_team_sizes;

DROP INDEX IF EXISTS competition.idx_comp_reg_comp_status;
DROP INDEX IF EXISTS competition.idx_comp_part_identities_core_user;
