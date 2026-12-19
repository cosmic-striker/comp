BEGIN;

DROP TABLE IF EXISTS competition.cms_pages;
DROP TABLE IF EXISTS competition.media_uploads;
DROP TABLE IF EXISTS competition.cheat_flags;
DROP TABLE IF EXISTS competition.issues;
DROP TABLE IF EXISTS competition.organizer_audit_log;
DROP TABLE IF EXISTS competition.organizer_notifications;

ALTER TABLE competition.competition_staff DROP CONSTRAINT IF EXISTS chk_staff_role;
UPDATE competition.competition_staff SET role = 'event_moderator' WHERE role = 'moderator';
ALTER TABLE competition.competition_staff ADD CONSTRAINT competition_staff_role_check
    CHECK (role IN ('organizer', 'warden', 'event_moderator'));
ALTER TABLE competition.competition_staff
    DROP COLUMN IF EXISTS username, DROP COLUMN IF EXISTS email, DROP COLUMN IF EXISTS password_hash,
    DROP COLUMN IF EXISTS password_enc, DROP COLUMN IF EXISTS organizer_id, DROP COLUMN IF EXISTS one_time_login_token,
    DROP COLUMN IF EXISTS token_expires_at, DROP COLUMN IF EXISTS last_login_at, DROP COLUMN IF EXISTS created_at,
    DROP COLUMN IF EXISTS legacy_id;

ALTER TABLE competition.competitions DROP CONSTRAINT IF EXISTS chk_comp_quota_state;
ALTER TABLE competition.competitions
    DROP COLUMN IF EXISTS plan, DROP COLUMN IF EXISTS approval_status, DROP COLUMN IF EXISTS rejection_reason,
    DROP COLUMN IF EXISTS visibility, DROP COLUMN IF EXISTS dynamic_scoring, DROP COLUMN IF EXISTS features,
    DROP COLUMN IF EXISTS organizer_email, DROP COLUMN IF EXISTS organizer_name, DROP COLUMN IF EXISTS organization,
    DROP COLUMN IF EXISTS contact_phone, DROP COLUMN IF EXISTS subscription_id, DROP COLUMN IF EXISTS quota_state,
    DROP COLUMN IF EXISTS hours_reserved, DROP COLUMN IF EXISTS hours_settled, DROP COLUMN IF EXISTS res_cpu,
    DROP COLUMN IF EXISTS res_memory_mb, DROP COLUMN IF EXISTS res_storage_gb, DROP COLUMN IF EXISTS res_instances,
    DROP COLUMN IF EXISTS actual_started_at, DROP COLUMN IF EXISTS actual_ended_at, DROP COLUMN IF EXISTS legacy_id;
ALTER TABLE competition.competitions DROP CONSTRAINT IF EXISTS chk_comp_status;
ALTER TABLE competition.competitions ADD CONSTRAINT chk_comp_status CHECK (status IN
    ('draft', 'published', 'registration_open', 'live', 'ended', 'archived', 'trashed'));

DROP TABLE IF EXISTS competition.organizer_usage_ledger;
DROP TABLE IF EXISTS competition.organizer_subscriptions;
DROP TABLE IF EXISTS competition.organizer_plans;

ALTER TABLE competition.organizers DROP CONSTRAINT IF EXISTS chk_organizer_status;
ALTER TABLE competition.organizers
    DROP COLUMN IF EXISTS username, DROP COLUMN IF EXISTS password_hash, DROP COLUMN IF EXISTS status,
    DROP COLUMN IF EXISTS display_name, DROP COLUMN IF EXISTS organization, DROP COLUMN IF EXISTS phone,
    DROP COLUMN IF EXISTS requested_plan, DROP COLUMN IF EXISTS last_login_at, DROP COLUMN IF EXISTS legacy_id;

COMMIT;
