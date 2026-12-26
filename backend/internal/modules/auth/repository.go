package auth

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/ExoQuest/exoquest-competition-backend-go/internal/database"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

var (
	ErrEmailTaken           = errors.New("an account with this email already exists")
	ErrUsernameTaken        = errors.New("this username is already taken")
	ErrAccountConflict      = errors.New("account already exists")
	ErrInvalidCredentials   = errors.New("invalid username/email or password")
	ErrEmailNotVerified     = errors.New("please verify your email before logging in")
	ErrAccountSuspended     = errors.New("this account has been suspended")
	ErrInvalidOTP           = errors.New("invalid verification code")
	ErrOTPExpired           = errors.New("verification code has expired")
	ErrOTPNotFound          = errors.New("verification code not found")
	ErrOTPAlreadyVerified   = errors.New("email is already verified")
	ErrSessionInvalid       = errors.New("session is invalid or expired")
	ErrSessionNotFound      = errors.New("session not found")
	ErrOAuthIdentityFound   = errors.New("oauth identity not found")
	ErrOAuthConflict        = errors.New("oauth identity is linked to another account")
	ErrOAuthProviderNotSet  = errors.New("oauth provider not configured")
	ErrOAuthExchange        = errors.New("oauth exchange failed")
	ErrOAuthEmailUnverified = errors.New("oauth provider did not return a verified email")
)

type CooldownError struct {
	Until time.Time
}

func (e *CooldownError) Error() string {
	return "too many attempts; try again later"
}

type RegistrationInput struct {
	Username    string
	Email       string
	Password    string
	CountryCode string
	Institution string
}

type Identity struct {
	ID              string
	ParticipantID   string
	Username        string
	Email           string
	PasswordHash    string
	Status          string
	EmailVerifiedAt *time.Time
	AvatarURL       string
}

type OTPResend struct {
	ParticipantID string
	IdentityID    string
	OTPID         string
	Username      string
	Email         string
	CodeSalt      string
	CodeHash      string
	ExpiresAt     time.Time
}

type VerifyResult struct {
	ParticipantID string
	IdentityID    string
	Username      string
	Email         string
	AvatarURL     string
}

type SessionUser struct {
	SessionID     string
	ParticipantID string
	IdentityID    string
	Username      string
	Email         string
	AvatarURL     string
	Status        string
}

type SessionInfo struct {
	ID         string    `json:"id"`
	DeviceName string    `json:"deviceName"`
	UserAgent  string    `json:"userAgent,omitempty"`
	IPAddress  string    `json:"ipAddress,omitempty"`
	CreatedAt  time.Time `json:"createdAt"`
	LastUsedAt time.Time `json:"lastUsedAt"`
	ExpiresAt  time.Time `json:"expiresAt"`
	Current    bool      `json:"current"`
}

type SessionCreateParams struct {
	ParticipantID  string
	IdentityID     string
	DeviceID       string
	DeviceName     string
	UserAgent      string
	IPAddress      string
	RefreshHash    string
	ExpiresAt      time.Time
	Now            time.Time
	TouchLoginTime bool
}

type OAuthIdentity struct {
	ParticipantID string
	IdentityID    string
	Username      string
	Email         string
	Status        string
	AvatarURL     string
}

type Repository struct{}

func NewRepository() *Repository {
	return &Repository{}
}

func pool() (*pgxpoolPool, error) {
	if database.CompPool == nil {
		return nil, errors.New("competition database not connected")
	}
	return &pgxpoolPool{pool: database.CompPool}, nil
}

// pgxpoolPool is a tiny wrapper to keep database imports localized while still
// allowing repository methods to share the nil-pool guard.
type pgxpoolPool struct {
	pool interface {
		Begin(context.Context) (pgx.Tx, error)
		QueryRow(context.Context, string, ...any) pgx.Row
		Query(context.Context, string, ...any) (pgx.Rows, error)
		Exec(context.Context, string, ...any) (pgconn.CommandTag, error)
	}
}

func mapUniqueViolation(err error) error {
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) && pgErr.Code == "23505" {
		name := strings.ToLower(pgErr.ConstraintName)
		switch {
		case strings.Contains(name, "email"):
			return ErrEmailTaken
		case strings.Contains(name, "username"):
			return ErrUsernameTaken
		default:
			return ErrAccountConflict
		}
	}
	return err
}

func (r *Repository) RegisterPending(
	ctx context.Context,
	username, email, passwordHash, countryCode, institution, codeSalt, codeHash string,
	now time.Time,
) (participantID, identityID, otpID string, err error) {
	p, err := pool()
	if err != nil {
		return "", "", "", err
	}
	participantID = uuid.NewString()
	identityID = uuid.NewString()
	otpID = uuid.NewString()

	tx, err := p.pool.Begin(ctx)
	if err != nil {
		return "", "", "", err
	}
	defer tx.Rollback(ctx)

	var emailExists, usernameExists bool
	if err := tx.QueryRow(ctx, `
		SELECT
			EXISTS(SELECT 1 FROM competition.participant_identities WHERE email = $1),
			EXISTS(SELECT 1 FROM competition.participant_identities WHERE username = $2)
	`, email, username).Scan(&emailExists, &usernameExists); err != nil {
		return "", "", "", err
	}
	if emailExists {
		return "", "", "", ErrEmailTaken
	}
	if usernameExists {
		return "", "", "", ErrUsernameTaken
	}

	if _, err := tx.Exec(ctx, `
		INSERT INTO competition.participants (
			id, full_name, display_name, country_code, institution, created_at, updated_at
		) VALUES ($1, $2, $2, $3, $4, $5, $5)
	`, participantID, username, countryCode, institution, now); err != nil {
		return "", "", "", mapUniqueViolation(err)
	}

	if _, err := tx.Exec(ctx, `
		INSERT INTO competition.participant_identities (
			id, participant_id, identity_type, username, email, password_hash,
			email_verified_at, status, created_at, updated_at
		) VALUES ($1, $2, 'standalone', $3, $4, $5, NULL, 'pending_verification', $6, $6)
	`, identityID, participantID, username, email, passwordHash, now); err != nil {
		return "", "", "", mapUniqueViolation(err)
	}

	if _, err := tx.Exec(ctx, `
		INSERT INTO competition.participant_email_otps (
			id, participant_id, identity_id, email, purpose, code_salt, code_hash,
			expires_at, created_at, updated_at
		) VALUES ($1, $2, $3, $4, 'registration', $5, $6, $7, $8, $8)
	`, otpID, participantID, identityID, email, codeSalt, codeHash, now.Add(OTPTTL), now); err != nil {
		return "", "", "", err
	}

	if err := tx.Commit(ctx); err != nil {
		return "", "", "", err
	}
	return participantID, identityID, otpID, nil
}

func (r *Repository) ResendOTP(ctx context.Context, email string, now time.Time) (*OTPResend, error) {
	p, err := pool()
	if err != nil {
		return nil, err
	}
	tx, err := p.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)

	var out OTPResend
	var lockedUntil *time.Time
	var identityStatus string
	err = tx.QueryRow(ctx, `
		SELECT o.id::text, o.participant_id::text, o.identity_id::text, o.email::text,
		       o.code_salt, o.code_hash, i.username, i.status, o.locked_until
		FROM competition.participant_email_otps o
		JOIN competition.participant_identities i ON i.id = o.identity_id
		WHERE o.email = $1 AND o.purpose = 'registration' AND o.consumed_at IS NULL
		ORDER BY o.created_at DESC
		LIMIT 1
		FOR UPDATE OF o, i
	`, email).Scan(
		&out.OTPID, &out.ParticipantID, &out.IdentityID, &out.Email,
		&out.CodeSalt, &out.CodeHash, &out.Username, &identityStatus, &lockedUntil,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, ErrOTPNotFound
		}
		return nil, err
	}
	if identityStatus != "pending_verification" {
		return nil, ErrOTPNotFound
	}
	if lockedUntil != nil && lockedUntil.After(now) {
		return nil, &CooldownError{Until: *lockedUntil}
	}

	out.ExpiresAt = now.Add(OTPTTL)
	if _, err := tx.Exec(ctx, `
		UPDATE competition.participant_email_otps
		SET expires_at = $1, failed_attempts = 0, attempt_window_started_at = $2,
		    locked_until = NULL, updated_at = $2
		WHERE id = $3
	`, out.ExpiresAt, now, out.OTPID); err != nil {
		return nil, err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}
	return &out, nil
}

func (r *Repository) VerifyOTP(ctx context.Context, email, code, secret string, now time.Time) (*VerifyResult, error) {
	p, err := pool()
	if err != nil {
		return nil, err
	}
	tx, err := p.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)

	var otpID, participantID, identityID, username, codeSalt, codeHash, identityStatus string
	var expiresAt, windowStart time.Time
	var failedAttempts int
	var lockedUntil, emailVerifiedAt *time.Time
	err = tx.QueryRow(ctx, `
		SELECT o.id::text, o.participant_id::text, o.identity_id::text, o.email::text,
		       o.code_salt, o.code_hash, o.expires_at, o.attempt_window_started_at,
		       o.failed_attempts, o.locked_until, i.username, i.status, i.email_verified_at
		FROM competition.participant_email_otps o
		JOIN competition.participant_identities i ON i.id = o.identity_id
		WHERE o.email = $1 AND o.purpose = 'registration' AND o.consumed_at IS NULL
		ORDER BY o.created_at DESC
		LIMIT 1
		FOR UPDATE OF o, i
	`, email).Scan(
		&otpID, &participantID, &identityID, &email,
		&codeSalt, &codeHash, &expiresAt, &windowStart,
		&failedAttempts, &lockedUntil, &username, &identityStatus, &emailVerifiedAt,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, ErrOTPNotFound
		}
		return nil, err
	}

	if lockedUntil != nil && lockedUntil.After(now) {
		return nil, &CooldownError{Until: *lockedUntil}
	}
	if !expiresAt.After(now) {
		return nil, ErrOTPExpired
	}

	if !OTPMatches(secret, codeSalt, codeHash, code) {
		if lockedUntil != nil || now.Sub(windowStart) >= OTPAttemptWindow {
			failedAttempts = 0
			windowStart = now
		}
		failedAttempts++
		var newLockedUntil *time.Time
		if failedAttempts >= OTPMaxFailedAttempts {
			until := now.Add(OTPCooldown)
			newLockedUntil = &until
		}
		if _, err := tx.Exec(ctx, `
			UPDATE competition.participant_email_otps
			SET failed_attempts = $1, attempt_window_started_at = $2,
			    locked_until = $3, updated_at = $2
			WHERE id = $4
		`, failedAttempts, windowStart, newLockedUntil, otpID); err != nil {
			return nil, err
		}
		if err := tx.Commit(ctx); err != nil {
			return nil, err
		}
		if newLockedUntil != nil {
			return nil, &CooldownError{Until: *newLockedUntil}
		}
		return nil, ErrInvalidOTP
	}

	if identityStatus == "suspended" || identityStatus == "disabled" {
		return nil, ErrAccountSuspended
	}

	if _, err := tx.Exec(ctx, `
		UPDATE competition.participant_email_otps
		SET consumed_at = $1, failed_attempts = 0, locked_until = NULL, updated_at = $1
		WHERE id = $2
	`, now, otpID); err != nil {
		return nil, err
	}
	if _, err := tx.Exec(ctx, `
		UPDATE competition.participant_identities
		SET email_verified_at = COALESCE(email_verified_at, $1), status = 'active',
		    last_login_at = $1, updated_at = $1
		WHERE id = $2
	`, now, identityID); err != nil {
		return nil, err
	}

	var avatarURL string
	err = tx.QueryRow(ctx, `
		SELECT COALESCE(profile_image_url, '')
		FROM competition.participants WHERE id = $1
	`, participantID).Scan(&avatarURL)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return nil, err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}

	return &VerifyResult{
		ParticipantID: participantID,
		IdentityID:    identityID,
		Username:      username,
		Email:         email,
		AvatarURL:     avatarURL,
	}, nil
}

func (r *Repository) FindIdentityForLogin(ctx context.Context, login string) (*Identity, error) {
	p, err := pool()
	if err != nil {
		return nil, err
	}
	var ident Identity
	err = p.pool.QueryRow(ctx, `
		SELECT pi.id::text, pi.participant_id::text, pi.username, pi.email::text,
		       COALESCE(pi.password_hash, ''), pi.status, pi.email_verified_at,
		       COALESCE(par.profile_image_url, '')
		FROM competition.participant_identities pi
		JOIN competition.participants par ON par.id = pi.participant_id
		WHERE pi.email = $1 OR pi.username = $2
		LIMIT 1
	`, strings.ToLower(strings.TrimSpace(login)), strings.TrimSpace(login)).Scan(
		&ident.ID, &ident.ParticipantID, &ident.Username, &ident.Email,
		&ident.PasswordHash, &ident.Status, &ident.EmailVerifiedAt, &ident.AvatarURL,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, ErrInvalidCredentials
		}
		return nil, err
	}
	return &ident, nil
}

func (r *Repository) CreateSession(ctx context.Context, params SessionCreateParams) (string, error) {
	p, err := pool()
	if err != nil {
		return "", err
	}
	tx, err := p.pool.Begin(ctx)
	if err != nil {
		return "", err
	}
	defer tx.Rollback(ctx)

	var lockedID string
	if err := tx.QueryRow(ctx, `
		SELECT id::text FROM competition.participants WHERE id = $1 FOR UPDATE
	`, params.ParticipantID).Scan(&lockedID); err != nil {
		return "", err
	}

	if _, err := tx.Exec(ctx, `
		UPDATE competition.participant_sessions
		SET revoked_at = $1, updated_at = $1
		WHERE participant_id = $2 AND device_id = $3 AND revoked_at IS NULL
	`, params.Now, params.ParticipantID, params.DeviceID); err != nil {
		return "", err
	}

	sessionID := uuid.NewString()
	if _, err := tx.Exec(ctx, `
		INSERT INTO competition.participant_sessions (
			id, participant_id, identity_id, device_id, device_name, user_agent, ip_address,
			refresh_token_hash, expires_at, last_used_at, created_at, updated_at
		) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $10, $10)
	`, sessionID, params.ParticipantID, params.IdentityID, params.DeviceID,
		params.DeviceName, params.UserAgent, params.IPAddress, params.RefreshHash,
		params.ExpiresAt, params.Now); err != nil {
		return "", mapUniqueViolation(err)
	}

	if params.TouchLoginTime {
		if _, err := tx.Exec(ctx, `
			UPDATE competition.participant_identities SET last_login_at = $1, updated_at = $1 WHERE id = $2
		`, params.Now, params.IdentityID); err != nil {
			return "", err
		}
	}

	if err := tx.Commit(ctx); err != nil {
		return "", err
	}
	return sessionID, nil
}

func (r *Repository) RefreshSession(ctx context.Context, refreshHash string, now, newExpiry time.Time) (*SessionUser, error) {
	p, err := pool()
	if err != nil {
		return nil, err
	}
	tx, err := p.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)

	var out SessionUser
	err = tx.QueryRow(ctx, `
		SELECT s.id::text, s.participant_id::text, s.identity_id::text,
		       pi.username, pi.email::text, pi.status, COALESCE(par.profile_image_url, '')
		FROM competition.participant_sessions s
		JOIN competition.participant_identities pi ON pi.id = s.identity_id
		JOIN competition.participants par ON par.id = s.participant_id
		WHERE s.refresh_token_hash = $1
		  AND s.revoked_at IS NULL
		  AND s.expires_at > $2
		LIMIT 1
		FOR UPDATE OF s
	`, refreshHash, now).Scan(
		&out.SessionID, &out.ParticipantID, &out.IdentityID,
		&out.Username, &out.Email, &out.Status, &out.AvatarURL,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, ErrSessionInvalid
		}
		return nil, err
	}
	if out.Status != "active" {
		if _, uerr := tx.Exec(ctx, `
			UPDATE competition.participant_sessions SET revoked_at = $1, updated_at = $1 WHERE id = $2
		`, now, out.SessionID); uerr != nil {
			return nil, uerr
		}
		if cerr := tx.Commit(ctx); cerr != nil {
			return nil, cerr
		}
		return nil, ErrAccountSuspended
	}

	if _, err := tx.Exec(ctx, `
		UPDATE competition.participant_sessions
		SET expires_at = $1, last_used_at = $2, updated_at = $2
		WHERE id = $3
	`, newExpiry, now, out.SessionID); err != nil {
		return nil, err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}
	return &out, nil
}

func (r *Repository) IsSessionActive(ctx context.Context, sessionID string, now time.Time) (bool, error) {
	p, err := pool()
	if err != nil {
		return false, err
	}
	var active bool
	err = p.pool.QueryRow(ctx, `
		SELECT EXISTS(
			SELECT 1
			FROM competition.participant_sessions s
			JOIN competition.participant_identities pi ON pi.id = s.identity_id
			WHERE s.id = $1
			  AND s.revoked_at IS NULL
			  AND s.expires_at > $2
			  AND pi.status = 'active'
		)
	`, sessionID, now).Scan(&active)
	return active, err
}

func (r *Repository) GetSessionUser(ctx context.Context, sessionID string, now time.Time) (*SessionUser, error) {
	p, err := pool()
	if err != nil {
		return nil, err
	}
	var out SessionUser
	err = p.pool.QueryRow(ctx, `
		SELECT s.id::text, s.participant_id::text, s.identity_id::text,
		       pi.username, pi.email::text, pi.status, COALESCE(par.profile_image_url, '')
		FROM competition.participant_sessions s
		JOIN competition.participant_identities pi ON pi.id = s.identity_id
		JOIN competition.participants par ON par.id = s.participant_id
		WHERE s.id = $1
		  AND s.revoked_at IS NULL
		  AND s.expires_at > $2
		  AND pi.status = 'active'
		LIMIT 1
	`, sessionID, now).Scan(
		&out.SessionID, &out.ParticipantID, &out.IdentityID,
		&out.Username, &out.Email, &out.Status, &out.AvatarURL,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, ErrSessionInvalid
		}
		return nil, err
	}
	return &out, nil
}

func (r *Repository) ListSessions(ctx context.Context, participantID, currentSessionID string, now time.Time) ([]SessionInfo, error) {
	p, err := pool()
	if err != nil {
		return nil, err
	}
	rows, err := p.pool.Query(ctx, `
		SELECT id::text, device_name, COALESCE(user_agent, ''), COALESCE(ip_address, ''),
		       created_at, last_used_at, expires_at
		FROM competition.participant_sessions
		WHERE participant_id = $1
		  AND revoked_at IS NULL
		  AND expires_at > $2
		ORDER BY last_used_at DESC, created_at DESC
	`, participantID, now)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	sessions := make([]SessionInfo, 0)
	for rows.Next() {
		var s SessionInfo
		if err := rows.Scan(&s.ID, &s.DeviceName, &s.UserAgent, &s.IPAddress,
			&s.CreatedAt, &s.LastUsedAt, &s.ExpiresAt); err != nil {
			return nil, err
		}
		s.Current = s.ID == currentSessionID
		sessions = append(sessions, s)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	return sessions, nil
}

func (r *Repository) RevokeSessionForParticipant(ctx context.Context, participantID, sessionID string, now time.Time) (bool, error) {
	p, err := pool()
	if err != nil {
		return false, err
	}
	tag, err := p.pool.Exec(ctx, `
		UPDATE competition.participant_sessions
		SET revoked_at = $1, updated_at = $1
		WHERE id = $2 AND participant_id = $3 AND revoked_at IS NULL
	`, now, sessionID, participantID)
	if err != nil {
		return false, err
	}
	return tag.RowsAffected() > 0, nil
}

func (r *Repository) RevokeSessionByHash(ctx context.Context, refreshHash string, now time.Time) error {
	p, err := pool()
	if err != nil {
		return err
	}
	_, err = p.pool.Exec(ctx, `
		UPDATE competition.participant_sessions
		SET revoked_at = $1, updated_at = $1
		WHERE refresh_token_hash = $2 AND revoked_at IS NULL
	`, now, refreshHash)
	return err
}

func (r *Repository) RevokeSessionByID(ctx context.Context, sessionID string, now time.Time) error {
	p, err := pool()
	if err != nil {
		return err
	}
	_, err = p.pool.Exec(ctx, `
		UPDATE competition.participant_sessions
		SET revoked_at = $1, updated_at = $1
		WHERE id = $2 AND revoked_at IS NULL
	`, now, sessionID)
	return err
}

func (r *Repository) UsernameExists(ctx context.Context, username string) (bool, error) {
	p, err := pool()
	if err != nil {
		return false, err
	}
	var exists bool
	err = p.pool.QueryRow(ctx, `
		SELECT EXISTS(SELECT 1 FROM competition.participant_identities WHERE username = $1)
	`, strings.TrimSpace(username)).Scan(&exists)
	return exists, err
}

func (r *Repository) FindOAuthIdentity(ctx context.Context, provider, providerUserID string) (*OAuthIdentity, error) {
	p, err := pool()
	if err != nil {
		return nil, err
	}
	var out OAuthIdentity
	err = p.pool.QueryRow(ctx, `
		SELECT o.participant_id::text, o.identity_id::text, pi.username, pi.email::text,
		       pi.status, COALESCE(par.profile_image_url, '')
		FROM competition.participant_oauth_identities o
		JOIN competition.participant_identities pi ON pi.id = o.identity_id
		JOIN competition.participants par ON par.id = o.participant_id
		WHERE o.provider = $1 AND o.provider_user_id = $2
		LIMIT 1
	`, provider, providerUserID).Scan(
		&out.ParticipantID, &out.IdentityID, &out.Username, &out.Email, &out.Status, &out.AvatarURL,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, ErrOAuthIdentityFound
		}
		return nil, err
	}
	return &out, nil
}

func (r *Repository) FindIdentityByEmail(ctx context.Context, email string) (*Identity, error) {
	p, err := pool()
	if err != nil {
		return nil, err
	}
	var ident Identity
	err = p.pool.QueryRow(ctx, `
		SELECT pi.id::text, pi.participant_id::text, pi.username, pi.email::text,
		       COALESCE(pi.password_hash, ''), pi.status, pi.email_verified_at,
		       COALESCE(par.profile_image_url, '')
		FROM competition.participant_identities pi
		JOIN competition.participants par ON par.id = pi.participant_id
		WHERE pi.email = $1
		LIMIT 1
	`, strings.ToLower(strings.TrimSpace(email))).Scan(
		&ident.ID, &ident.ParticipantID, &ident.Username, &ident.Email,
		&ident.PasswordHash, &ident.Status, &ident.EmailVerifiedAt, &ident.AvatarURL,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, ErrOAuthIdentityFound
		}
		return nil, err
	}
	return &ident, nil
}

func (r *Repository) LinkOAuthIdentity(ctx context.Context, provider, providerUserID, email, participantID, identityID, avatarURL string, now time.Time) error {
	p, err := pool()
	if err != nil {
		return err
	}
	tx, err := p.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)

	var status string
	err = tx.QueryRow(ctx, `
		UPDATE competition.participant_identities
		SET email_verified_at = COALESCE(email_verified_at, $1),
		    status = CASE WHEN status = 'pending_verification' THEN 'active' ELSE status END,
		    last_login_at = $1, updated_at = $1
		WHERE id = $2
		RETURNING status
	`, now, identityID).Scan(&status)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrOAuthIdentityFound
		}
		return err
	}
	if status == "suspended" || status == "disabled" {
		return ErrAccountSuspended
	}

	if _, err := tx.Exec(ctx, `
		INSERT INTO competition.participant_oauth_identities (
			id, participant_id, identity_id, provider, provider_user_id, email, created_at, updated_at
		) VALUES ($1, $2, $3, $4, $5, $6, $7, $7)
		ON CONFLICT (provider, provider_user_id) DO NOTHING
	`, uuid.NewString(), participantID, identityID, provider, providerUserID, strings.ToLower(email), now); err != nil {
		return mapUniqueViolation(err)
	}

	var linkedParticipantID, linkedIdentityID string
	if err := tx.QueryRow(ctx, `
		SELECT participant_id::text, identity_id::text
		FROM competition.participant_oauth_identities
		WHERE provider = $1 AND provider_user_id = $2
	`, provider, providerUserID).Scan(&linkedParticipantID, &linkedIdentityID); err != nil {
		return err
	}
	if linkedParticipantID != participantID || linkedIdentityID != identityID {
		return ErrOAuthConflict
	}

	if avatarURL != "" {
		if _, err := tx.Exec(ctx, `
			UPDATE competition.participants
			SET profile_image_url = $1, updated_at = $2
			WHERE id = $3 AND (profile_image_url IS NULL OR profile_image_url = '')
		`, avatarURL, now, participantID); err != nil {
			return err
		}
	}

	if err := tx.Commit(ctx); err != nil {
		return err
	}
	return nil
}

func (r *Repository) CreateOAuthParticipant(ctx context.Context, provider, providerUserID, email, username, avatarURL string, now time.Time) (participantID, identityID string, err error) {
	p, err := pool()
	if err != nil {
		return "", "", err
	}
	tx, err := p.pool.Begin(ctx)
	if err != nil {
		return "", "", err
	}
	defer tx.Rollback(ctx)

	var emailExists, usernameExists bool
	if err := tx.QueryRow(ctx, `
		SELECT
			EXISTS(SELECT 1 FROM competition.participant_identities WHERE email = $1),
			EXISTS(SELECT 1 FROM competition.participant_identities WHERE username = $2)
	`, strings.ToLower(email), username).Scan(&emailExists, &usernameExists); err != nil {
		return "", "", err
	}
	if emailExists {
		return "", "", ErrEmailTaken
	}
	if usernameExists {
		return "", "", ErrUsernameTaken
	}

	participantID = uuid.NewString()
	identityID = uuid.NewString()
	if _, err := tx.Exec(ctx, `
		INSERT INTO competition.participants (
			id, full_name, display_name, country_code, profile_image_url, created_at, updated_at
		) VALUES ($1, $2, $2, 'US', NULLIF($3, ''), $4, $4)
	`, participantID, username, avatarURL, now); err != nil {
		return "", "", mapUniqueViolation(err)
	}

	if _, err := tx.Exec(ctx, `
		INSERT INTO competition.participant_identities (
			id, participant_id, identity_type, username, email, password_hash,
			email_verified_at, status, last_login_at, created_at, updated_at
		) VALUES ($1, $2, 'exoquest', $3, $4, NULL, $5, 'active', $5, $5, $5)
	`, identityID, participantID, username, strings.ToLower(email), now); err != nil {
		return "", "", mapUniqueViolation(err)
	}

	if _, err := tx.Exec(ctx, `
		INSERT INTO competition.participant_oauth_identities (
			id, participant_id, identity_id, provider, provider_user_id, email, created_at, updated_at
		) VALUES ($1, $2, $3, $4, $5, $6, $7, $7)
	`, uuid.NewString(), participantID, identityID, provider, providerUserID, strings.ToLower(email), now); err != nil {
		return "", "", mapUniqueViolation(err)
	}

	if err := tx.Commit(ctx); err != nil {
		return "", "", err
	}
	return participantID, identityID, nil
}

func (r *Repository) Cleanup(ctx context.Context, now time.Time) error {
	p, err := pool()
	if err != nil {
		return err
	}
	otpCutoff := now.Add(-7 * 24 * time.Hour)
	sessionCutoff := now.Add(-30 * 24 * time.Hour)
	if _, err := p.pool.Exec(ctx, `
		DELETE FROM competition.participant_email_otps
		WHERE (consumed_at IS NOT NULL AND consumed_at < $1)
		   OR (expires_at < $1)
	`, otpCutoff); err != nil {
		return err
	}
	if _, err := p.pool.Exec(ctx, `
		DELETE FROM competition.participant_sessions
		WHERE (revoked_at IS NOT NULL AND revoked_at < $1)
		   OR (expires_at < $1)
	`, sessionCutoff); err != nil {
		return err
	}
	return nil
}

func NewSessionValidator(repo *Repository) func(ctx context.Context, sessionID string) (bool, error) {
	return func(ctx context.Context, sessionID string) (bool, error) {
		return repo.IsSessionActive(ctx, sessionID, time.Now().UTC())
	}
}

func NewJanitor(repo *Repository, interval time.Duration) func(ctx context.Context) {
	if interval <= 0 {
		interval = time.Hour
	}
	return func(ctx context.Context) {
		ticker := time.NewTicker(interval)
		defer ticker.Stop()
		for {
			select {
			case <-ctx.Done():
				return
			case <-ticker.C:
				runCtx, cancel := context.WithTimeout(ctx, 15*time.Second)
				if err := repo.Cleanup(runCtx, time.Now().UTC()); err != nil && !errors.Is(err, context.Canceled) {
					fmt.Printf("[Auth Janitor] cleanup failed: %v\n", err)
				}
				cancel()
			}
		}
	}
}
