-- =============================================================================
-- Migration: 000007_participant_auth_sessions.down.sql
-- Description: Removes participant OTP, session, and OAuth identity tables.
-- Database: exoquest_competition
-- =============================================================================

DROP TABLE IF EXISTS competition.participant_oauth_identities CASCADE;
DROP TABLE IF EXISTS competition.participant_sessions CASCADE;
DROP TABLE IF EXISTS competition.participant_email_otps CASCADE;
