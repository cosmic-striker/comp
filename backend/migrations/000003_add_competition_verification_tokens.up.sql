ALTER TABLE competition.competitions 
ADD COLUMN IF NOT EXISTS email_verification_token VARCHAR(255),
ADD COLUMN IF NOT EXISTS token_expires_at TIMESTAMPTZ;

ALTER TABLE competition.competitions 
ALTER COLUMN status TYPE VARCHAR(32);
