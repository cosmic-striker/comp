-- =============================================================================
-- Migration: 000005_reconcile_live_competition_schema.down.sql
-- Description: Revert the objects 000005 introduced that did NOT exist on the live database.
--   The competitions columns, nullable created_by and the widened status CHECK are deliberately
--   kept: they pre-date this migration on live/production databases, and dropping them would
--   destroy production data. Remove them by hand only on a database that never had them.
-- Database: exoquest_competition
-- =============================================================================

DROP TABLE IF EXISTS competition.site_content;
DROP INDEX IF EXISTS competition.idx_comp_competitions_approval;
DROP INDEX IF EXISTS competition.idx_comp_cheat_logs_comp_created;
DROP INDEX IF EXISTS competition.idx_comp_issues_comp_status;
DROP INDEX IF EXISTS competition.idx_comp_issues_comp_created;
DROP INDEX IF EXISTS competition.idx_comp_org_cred_login_token;
DROP INDEX IF EXISTS competition.idx_comp_org_cred_lower_email;
DROP INDEX IF EXISTS competition.idx_comp_org_cred_lower_username;
ALTER TABLE competition.organizer_credentials DROP CONSTRAINT IF EXISTS uq_comp_org_cred_comp_username;
