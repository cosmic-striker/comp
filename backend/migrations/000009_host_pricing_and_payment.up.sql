-- Host request pricing, configurable plans/features, payment state and QR settings.
-- Additive only: new tables and new nullable competition columns.

CREATE TABLE IF NOT EXISTS competition.host_features (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    key         VARCHAR(40) UNIQUE NOT NULL,
    name        VARCHAR(120) NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    price_cents INTEGER NOT NULL DEFAULT 0 CHECK (price_cents >= 0),
    active      BOOLEAN NOT NULL DEFAULT TRUE,
    sort_order  INTEGER NOT NULL DEFAULT 0,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS competition.host_plans (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    key                 VARCHAR(32) UNIQUE NOT NULL,
    name                VARCHAR(120) NOT NULL,
    description         TEXT NOT NULL DEFAULT '',
    price_cents         INTEGER NOT NULL DEFAULT 0 CHECK (price_cents >= 0),
    max_duration_hours  INTEGER NOT NULL DEFAULT 24 CHECK (max_duration_hours > 0),
    max_waves           INTEGER NOT NULL DEFAULT 10 CHECK (max_waves >= 0),
    max_instances       INTEGER NOT NULL DEFAULT 25 CHECK (max_instances >= 0),
    max_team_size       INTEGER NOT NULL DEFAULT 20 CHECK (max_team_size > 0),
    subdomain_enabled   BOOLEAN NOT NULL DEFAULT FALSE,
    badge               VARCHAR(40) NOT NULL DEFAULT '',
    is_popular          BOOLEAN NOT NULL DEFAULT FALSE,
    active              BOOLEAN NOT NULL DEFAULT TRUE,
    sort_order          INTEGER NOT NULL DEFAULT 0,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS competition.host_plan_features (
    plan_id    UUID NOT NULL REFERENCES competition.host_plans(id) ON DELETE CASCADE,
    feature_id UUID NOT NULL REFERENCES competition.host_features(id) ON DELETE CASCADE,
    PRIMARY KEY (plan_id, feature_id)
);

CREATE TABLE IF NOT EXISTS competition.host_payment_settings (
    id           BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (id = TRUE),
    instructions TEXT NOT NULL DEFAULT '',
    qr_filename  TEXT NULL,
    updated_by   UUID NULL,
    updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE competition.competitions
    ADD COLUMN IF NOT EXISTS request_status VARCHAR(40) NULL,
    ADD COLUMN IF NOT EXISTS host_plan_id UUID NULL,
    ADD COLUMN IF NOT EXISTS host_plan_name VARCHAR(120) NULL,
    ADD COLUMN IF NOT EXISTS selected_features JSONB NULL,
    ADD COLUMN IF NOT EXISTS total_price_cents INTEGER NULL,
    ADD COLUMN IF NOT EXISTS payment_submitted_at TIMESTAMPTZ NULL,
    ADD COLUMN IF NOT EXISTS payment_confirmed_at TIMESTAMPTZ NULL;

CREATE INDEX IF NOT EXISTS idx_comp_competitions_request_status ON competition.competitions (request_status, created_at DESC);

INSERT INTO competition.host_features (id, key, name, description, price_cents, active, sort_order) VALUES
    ('10000000-0000-0000-0000-000000000001', 'cheat_detection', 'Cheat Detection System', 'Collision, shared-IP and submission velocity monitoring.', 200000, TRUE, 10),
    ('10000000-0000-0000-0000-000000000002', 'webhooks', 'Discord Webhooks', 'Send solve and event notifications to Discord.', 100000, TRUE, 20),
    ('10000000-0000-0000-0000-000000000003', 'data_export', '1-Click Data Export', 'Export competition data after the event.', 100000, TRUE, 30),
    ('10000000-0000-0000-0000-000000000004', 'mail_service', 'Custom Mail Service', 'Competition-branded participant email notifications.', 150000, TRUE, 40),
    ('10000000-0000-0000-0000-000000000005', 'custom_theme', 'Custom Themes', 'Apply custom themes to the competition arena.', 300000, TRUE, 50),
    ('10000000-0000-0000-0000-000000000006', 'ip_restriction', 'IP Restriction', 'Restrict competition access to approved networks.', 250000, TRUE, 60)
ON CONFLICT (id) DO NOTHING;

INSERT INTO competition.host_plans (
    id, key, name, description, price_cents, max_duration_hours, max_waves, max_instances,
    max_team_size, subdomain_enabled, badge, is_popular, active, sort_order
) VALUES
    ('20000000-0000-0000-0000-000000000001', 'basic', 'Basic', 'Perfect for local clubs, study groups, and community hackathons.', 500000, 10, 2, 10, 10, FALSE, '', FALSE, TRUE, 10),
    ('20000000-0000-0000-0000-000000000002', 'pro', 'Pro', 'Engineered for university CTFs, corporate hackathons, and security summits.', 1500000, 50, 10, 25, 20, TRUE, 'RECOMMENDED', TRUE, TRUE, 20),
    ('20000000-0000-0000-0000-000000000003', 'enterprise', 'Enterprise & University', 'Full white-label solution for national cyber competitions and defense leagues.', 5000000, 100, 25, 50, 50, TRUE, '', FALSE, TRUE, 30),
    ('20000000-0000-0000-0000-000000000004', 'custom', 'Custom', 'Build your own plan from the available features.', 0, 100, 25, 50, 20, TRUE, '', FALSE, TRUE, 40)
ON CONFLICT (id) DO NOTHING;

INSERT INTO competition.host_plan_features (plan_id, feature_id)
SELECT p.id, f.id
FROM competition.host_plans p
JOIN competition.host_features f ON (
    (p.key = 'pro' AND f.key IN ('cheat_detection', 'webhooks', 'data_export', 'mail_service'))
    OR (p.key = 'enterprise' AND f.key IN ('cheat_detection', 'webhooks', 'data_export', 'mail_service', 'custom_theme', 'ip_restriction'))
)
ON CONFLICT (plan_id, feature_id) DO NOTHING;

INSERT INTO competition.host_payment_settings (id, instructions)
VALUES (TRUE, 'Scan the QR code to pay the competition hosting total. After paying, submit the payment confirmation from the host page. The platform team will verify your payment and take the event live.')
ON CONFLICT (id) DO NOTHING;
