-- Admin competition edit audit trail and competition-level rejection moderation actions.
-- Additive: existing organizer audit rows and participant moderation actions stay valid.

ALTER TABLE competition.organizer_audit_log
    ALTER COLUMN organizer_id DROP NOT NULL;

ALTER TABLE competition.organizer_audit_log
    ADD COLUMN IF NOT EXISTS actor_admin_id UUID NULL,
    ADD COLUMN IF NOT EXISTS competition_id UUID NULL,
    ADD COLUMN IF NOT EXISTS changed_fields JSONB NULL;

CREATE INDEX IF NOT EXISTS idx_oaudit_comp ON competition.organizer_audit_log(competition_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_oaudit_admin ON competition.organizer_audit_log(actor_admin_id, created_at DESC);

ALTER TABLE competition.moderation_actions
    ALTER COLUMN registration_id DROP NOT NULL;

ALTER TABLE competition.moderation_actions
    DROP CONSTRAINT IF EXISTS moderation_actions_action_type_check;

ALTER TABLE competition.moderation_actions
    ADD CONSTRAINT moderation_actions_action_type_check
    CHECK (action_type IN ('warn', 'mute', 'disqualify', 'ban', 'reject'));
