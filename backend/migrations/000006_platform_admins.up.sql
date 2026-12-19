-- =============================================================================
-- Migration: 000006_platform_admins.up.sql
-- Description:
--   1. Platform administrator accounts for the Competition admin console.
--      Accounts are bootstrapped from BOOTSTRAP_ADMIN_USERNAME / EMAIL / PASSWORD
--      on first start when this table is empty; nothing is seeded here and no
--      password is baked into the image.
--   2. Reconciliation columns used by the competition backends that were
--      previously added ad-hoc at runtime (flag_format, favicon_url).
-- Database: exoquest_competition
-- =============================================================================

CREATE TABLE IF NOT EXISTS competition.platform_admins (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    username      VARCHAR(64)  NOT NULL,
    email         VARCHAR(255) NOT NULL,
    password_hash TEXT         NOT NULL,
    role          VARCHAR(32)  NOT NULL DEFAULT 'admin' CHECK (role IN ('admin', 'superadmin')),
    status        VARCHAR(24)  NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
    last_login_at TIMESTAMPTZ NULL,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_platform_admins_username ON competition.platform_admins (LOWER(username));
CREATE UNIQUE INDEX IF NOT EXISTS uq_platform_admins_email ON competition.platform_admins (LOWER(email));

ALTER TABLE competition.competitions
    ADD COLUMN IF NOT EXISTS flag_format VARCHAR(40) NOT NULL DEFAULT 'EXOQ',
    ADD COLUMN IF NOT EXISTS favicon_url TEXT NULL;
