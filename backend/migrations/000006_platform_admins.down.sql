-- =============================================================================
-- Migration: 000006_platform_admins.down.sql
-- =============================================================================

ALTER TABLE competition.competitions
    DROP COLUMN IF EXISTS favicon_url,
    DROP COLUMN IF EXISTS flag_format;

DROP TABLE IF EXISTS competition.platform_admins;
