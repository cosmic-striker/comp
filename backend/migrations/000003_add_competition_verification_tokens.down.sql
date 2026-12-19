ALTER TABLE competition.competitions 
ALTER COLUMN status TYPE VARCHAR(24);

ALTER TABLE competition.competitions 
DROP COLUMN IF EXISTS email_verification_token,
DROP COLUMN IF EXISTS token_expires_at;
