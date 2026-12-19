-- =============================================================================
-- Migration: 000004_add_missing_competition_tables.down.sql
-- Description: Drop tables added in 000004 (DESTROYS their data)
-- Database: exoquest_competition
-- =============================================================================

DROP TABLE IF EXISTS competition.cheat_logs;
DROP TABLE IF EXISTS competition.issues;
DROP TABLE IF EXISTS competition.organizer_credentials;
