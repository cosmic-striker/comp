-- Revert 000009_host_pricing_and_payment.up.sql.

ALTER TABLE competition.competitions
    DROP COLUMN IF EXISTS payment_confirmed_at,
    DROP COLUMN IF EXISTS payment_submitted_at,
    DROP COLUMN IF EXISTS total_price_cents,
    DROP COLUMN IF EXISTS selected_features,
    DROP COLUMN IF EXISTS host_plan_name,
    DROP COLUMN IF EXISTS host_plan_id,
    DROP COLUMN IF EXISTS request_status;

DROP INDEX IF EXISTS competition.idx_comp_competitions_request_status;
DROP TABLE IF EXISTS competition.host_plan_features;
DROP TABLE IF EXISTS competition.host_plans;
DROP TABLE IF EXISTS competition.host_features;
DROP TABLE IF EXISTS competition.host_payment_settings;
