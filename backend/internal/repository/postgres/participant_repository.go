package postgres

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/ExoQuest/exoquest-competition-backend-go/internal/crypto"
	"github.com/ExoQuest/exoquest-competition-backend-go/internal/database"
	"github.com/ExoQuest/exoquest-competition-backend-go/internal/models"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

var (
	ErrUserNotFound        = errors.New("user not found")
	ErrInvalidCredentials  = errors.New("invalid email/username or password")
	ErrEmailNotVerified    = errors.New("please verify your email before logging in")
	ErrEmailTaken          = errors.New("an account with this email already exists")
	ErrUsernameTaken       = errors.New("this username is already taken")
	ErrInvalidVerification = errors.New("invalid or expired verification token")
)

type ParticipantRepository struct{}

func NewParticipantRepository() *ParticipantRepository {
	return &ParticipantRepository{}
}

// CheckUniqueness checks whether email or username already exist in participant_identities
func (r *ParticipantRepository) CheckUniqueness(ctx context.Context, email, username string) (bool, bool, error) {
	pool := database.CompPool
	if pool == nil {
		return false, false, errors.New("competition database not connected")
	}

	query := `
		SELECT
			EXISTS(SELECT 1 FROM competition.participant_identities WHERE email = $1) AS email_exists,
			EXISTS(SELECT 1 FROM competition.participant_identities WHERE username = $2) AS username_exists;
	`
	var emailExists, usernameExists bool
	err := pool.QueryRow(ctx, query, strings.ToLower(email), username).Scan(&emailExists, &usernameExists)
	if err != nil {
		return false, false, err
	}
	return emailExists, usernameExists, nil
}

// RegisterStandalone creates participant and participant_identity in an atomic transaction
func (r *ParticipantRepository) RegisterStandalone(
	ctx context.Context,
	fullName, username, email, password string,
	countryCode, institution string,
	autoVerify bool,
) (string, string, string, error) {
	pool := database.CompPool
	if pool == nil {
		return "", "", "", errors.New("competition database not connected")
	}

	hashedPassword, err := crypto.HashPassword(password)
	if err != nil {
		return "", "", "", fmt.Errorf("failed to hash password: %w", err)
	}

	participantID := uuid.NewString()
	identityID := uuid.NewString()
	now := time.Now().UTC()

	status := "pending_verification"
	var verifiedAt *time.Time
	if autoVerify {
		status = "active"
		verifiedAt = &now
	}

	tokenBytes := make([]byte, 24)
	if _, err := rand.Read(tokenBytes); err != nil {
		return "", "", "", fmt.Errorf("failed to generate verification token: %w", err)
	}
	verificationToken := hex.EncodeToString(tokenBytes)
	verificationID := uuid.NewString()
	tokenExpiresAt := now.Add(24 * time.Hour)

	tx, err := pool.Begin(ctx)
	if err != nil {
		return "", "", "", fmt.Errorf("failed to begin transaction: %w", err)
	}
	defer tx.Rollback(ctx)

	// 1. Insert participant profile
	insertPartQuery := `
		INSERT INTO competition.participants (id, full_name, display_name, country_code, institution, created_at, updated_at)
		VALUES ($1, $2, $3, $4, $5, $6, $6);
	`
	_, err = tx.Exec(ctx, insertPartQuery, participantID, fullName, username, countryCode, institution, now)
	if err != nil {
		return "", "", "", fmt.Errorf("failed to insert participant profile: %w", err)
	}

	// 2. Insert participant identity
	insertIdentityQuery := `
		INSERT INTO competition.participant_identities (
			id, participant_id, identity_type, username, email, password_hash, email_verified_at, status, created_at, updated_at
		) VALUES ($1, $2, 'standalone', $3, $4, $5, $6, $7, $8, $8);
	`
	_, err = tx.Exec(ctx, insertIdentityQuery, identityID, participantID, username, strings.ToLower(email), hashedPassword, verifiedAt, status, now)
	if err != nil {
		return "", "", "", fmt.Errorf("failed to insert participant identity: %w", err)
	}

	// 3. Insert verification token
	insertTokenQuery := `
		INSERT INTO competition.participant_email_verifications (
			id, email, token_hash, expires_at, created_at
		) VALUES ($1, $2, $3, $4, $5);
	`
	_, err = tx.Exec(ctx, insertTokenQuery, verificationID, strings.ToLower(email), verificationToken, tokenExpiresAt, now)
	if err != nil {
		return "", "", "", fmt.Errorf("failed to insert verification token: %w", err)
	}

	if err := tx.Commit(ctx); err != nil {
		return "", "", "", fmt.Errorf("failed to commit registration: %w", err)
	}

	return participantID, identityID, verificationToken, nil
}

// VerifyEmail marks an email verification token as consumed and activates the identity
func (r *ParticipantRepository) VerifyEmail(ctx context.Context, token string) error {
	pool := database.CompPool
	if pool == nil {
		return errors.New("competition database not connected")
	}

	tx, err := pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)

	var targetEmail string
	query := `
		SELECT email
		FROM competition.participant_email_verifications
		WHERE token_hash = $1 AND expires_at > now() AND used_at IS NULL
		FOR UPDATE;
	`
	err = tx.QueryRow(ctx, query, token).Scan(&targetEmail)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrInvalidVerification
		}
		return err
	}

	now := time.Now().UTC()
	_, err = tx.Exec(ctx, `
		UPDATE competition.participant_email_verifications
		SET used_at = $1
		WHERE token_hash = $2;
	`, now, token)
	if err != nil {
		return err
	}

	_, err = tx.Exec(ctx, `
		UPDATE competition.participant_identities
		SET email_verified_at = $1, status = 'active', updated_at = $1
		WHERE email = $2;
	`, now, targetEmail)
	if err != nil {
		return err
	}

	return tx.Commit(ctx)
}

// Login authenticates a participant and returns their identity and profile
func (r *ParticipantRepository) Login(ctx context.Context, loginKey, password string) (*models.ParticipantIdentity, *models.Participant, error) {
	pool := database.CompPool
	if pool == nil {
		return nil, nil, errors.New("competition database not connected")
	}

	trimmedKey := strings.TrimSpace(loginKey)
	lowerKey := strings.ToLower(trimmedKey)

	query := `
		SELECT
			pi.id, pi.participant_id, pi.identity_type, pi.core_user_id,
			pi.username, pi.email, pi.password_hash, pi.email_verified_at,
			pi.status, pi.last_login_at, pi.created_at, pi.updated_at,
			p.full_name, p.display_name, p.country_code, p.institution, p.profile_image_url
		FROM competition.participant_identities pi
		JOIN competition.participants p ON pi.participant_id = p.id
		WHERE (pi.email = $1 OR pi.username = $2)
		LIMIT 1;
	`

	var ident models.ParticipantIdentity
	var prof models.Participant
	var coreUserID *string
	var pwdHash string
	var displayName, profImg, institution *string

	err := pool.QueryRow(ctx, query, lowerKey, trimmedKey).Scan(
		&ident.ID, &ident.ParticipantID, &ident.IdentityType, &coreUserID,
		&ident.Username, &ident.Email, &pwdHash, &ident.EmailVerifiedAt,
		&ident.Status, &ident.LastLoginAt, &ident.CreatedAt, &ident.UpdatedAt,
		&prof.FullName, &displayName, &prof.CountryCode, &institution, &profImg,
	)

	// If found in competition DB
	if err == nil {
		if !crypto.VerifyPassword(pwdHash, password) {
			return nil, nil, ErrInvalidCredentials
		}

		if ident.Status == "pending_verification" && ident.EmailVerifiedAt == nil {
			return nil, nil, ErrEmailNotVerified
		}

		now := time.Now().UTC()
		_, _ = pool.Exec(ctx, `UPDATE competition.participant_identities SET last_login_at = $1 WHERE id = $2;`, now, ident.ID)

		prof.ID = ident.ParticipantID
		if displayName != nil {
			prof.DisplayName = *displayName
		}
		if institution != nil {
			prof.Institution = *institution
		}
		if profImg != nil {
			prof.ProfileImageURL = *profImg
		}
		return &ident, &prof, nil
	}

	if !errors.Is(err, pgx.ErrNoRows) {
		return nil, nil, err
	}

	return nil, nil, ErrInvalidCredentials
}
