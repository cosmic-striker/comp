-- =============================================================================
-- Migration Rollback: 000001_create_competition_schema.down.sql
-- =============================================================================

DROP TABLE IF EXISTS competition.outbox_events CASCADE;
DROP TABLE IF EXISTS competition.moderation_actions CASCADE;
DROP TABLE IF EXISTS competition.announcements CASCADE;
DROP TABLE IF EXISTS competition.challenge_instances CASCADE;
DROP TABLE IF EXISTS competition.leaderboard_snapshots CASCADE;
DROP TABLE IF EXISTS competition.score_events CASCADE;
DROP TABLE IF EXISTS competition.solves CASCADE;
DROP TABLE IF EXISTS competition.submissions CASCADE;
DROP TABLE IF EXISTS competition.wave_challenges CASCADE;
DROP TABLE IF EXISTS competition.waves CASCADE;
DROP TABLE IF EXISTS competition.challenge_runtime CASCADE;
DROP TABLE IF EXISTS competition.challenge_hints CASCADE;
DROP TABLE IF EXISTS competition.challenge_resources CASCADE;
DROP TABLE IF EXISTS competition.challenge_flags CASCADE;
DROP TABLE IF EXISTS competition.challenge_versions CASCADE;
DROP TABLE IF EXISTS competition.challenges CASCADE;
DROP TABLE IF EXISTS competition.team_invitations CASCADE;
DROP TABLE IF EXISTS competition.team_members CASCADE;
DROP TABLE IF EXISTS competition.teams CASCADE;
DROP TABLE IF EXISTS competition.registrations CASCADE;
DROP TABLE IF EXISTS competition.participant_email_verifications CASCADE;
DROP TABLE IF EXISTS competition.participant_identities CASCADE;
DROP TABLE IF EXISTS competition.participants CASCADE;
DROP TABLE IF EXISTS competition.competition_staff CASCADE;
DROP TABLE IF EXISTS competition.competition_settings CASCADE;
DROP TABLE IF EXISTS competition.competitions CASCADE;
DROP TABLE IF EXISTS competition.organizer_members CASCADE;
DROP TABLE IF EXISTS competition.organizers CASCADE;

DROP SCHEMA IF EXISTS competition CASCADE;
