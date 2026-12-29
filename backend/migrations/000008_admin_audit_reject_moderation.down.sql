DELETE FROM competition.moderation_actions WHERE action_type = 'reject';

ALTER TABLE competition.moderation_actions
    DROP CONSTRAINT IF EXISTS moderation_actions_action_type_check;

ALTER TABLE competition.moderation_actions
    ADD CONSTRAINT moderation_actions_action_type_check
    CHECK (action_type IN ('warn', 'mute', 'disqualify', 'ban'));

ALTER TABLE competition.moderation_actions
    ALTER COLUMN registration_id SET NOT NULL;

DROP INDEX IF EXISTS competition.idx_oaudit_admin;
DROP INDEX IF EXISTS competition.idx_oaudit_comp;

ALTER TABLE competition.organizer_audit_log
    DROP COLUMN IF EXISTS changed_fields,
    DROP COLUMN IF EXISTS competition_id,
    DROP COLUMN IF EXISTS actor_admin_id;

ALTER TABLE competition.organizer_audit_log
    ALTER COLUMN organizer_id SET NOT NULL;
