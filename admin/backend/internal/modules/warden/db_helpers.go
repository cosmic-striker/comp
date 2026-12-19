package warden

import (
	"context"
	"strings"
	"time"

	"github.com/ExoQuest/exoquest-competition-config-backend-go/internal/database"
	"github.com/ExoQuest/exoquest-competition-config-backend-go/internal/models"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// EnsureUUID ensures the returned string is a valid UUID, generating one deterministically if needed
func EnsureUUID(val string) string {
	val = strings.TrimSpace(val)
	if _, err := uuid.Parse(val); err == nil {
		return val
	}
	if val == "" {
		return uuid.NewString()
	}
	return uuid.NewSHA1(uuid.NameSpaceOID, []byte(val)).String()
}

// GetCompetitionByIDOrSlug retrieves a competition by ID or slug
func GetCompetitionByIDOrSlug(ctx context.Context, idOrSlug string) (*models.Competition, error) {
	if database.CompPool == nil {
		return nil, pgx.ErrNoRows
	}

	query := `
		SELECT 
			id::text, title, slug, COALESCE(description, ''), primary_domain,
			starts_at, ends_at, status, approval_status, email_verified,
			COALESCE(email_verification_token, ''), token_expires_at, plan,
			participation_mode, COALESCE(team_min_size, 1), COALESCE(team_max_size, 4),
			COALESCE(warden_id, ''), COALESCE(warden_email, ''),
			COALESCE(organizer_name, ''), COALESCE(organizer_email, ''),
			COALESCE(organization, ''), COALESCE(contact_phone, ''),
			COALESCE(max_waves, 10), COALESCE(max_instances, 25),
			COALESCE(cheat_detection_enabled, true), COALESCE(webhook_enabled, true),
			COALESCE(data_export_enabled, true), COALESCE(mail_service_enabled, true),
			COALESCE(custom_theme_access, false), COALESCE(ip_restriction_enabled, false),
			COALESCE(banner_url, ''), COALESCE(rules, ''),
			COALESCE(dynamic_scoring, true), COALESCE(scoreboard_visibility, 'public'),
			COALESCE(tags, '{}'), created_at, updated_at
		FROM competition.competitions
		WHERE id::text = $1 OR slug = $1
		LIMIT 1;
	`

	row := database.CompPool.QueryRow(ctx, query, idOrSlug)
	return scanCompetitionRow(row)
}

func scanCompetitionRow(row pgx.Row) (*models.Competition, error) {
	var comp models.Competition
	var tokenExpiresAt *time.Time
	var teamMinSize, teamMaxSize int16
	var tags []string

	err := row.Scan(
		&comp.ID,
		&comp.Title,
		&comp.Slug,
		&comp.Description,
		&comp.PrimaryDomain,
		&comp.StartTime,
		&comp.EndTime,
		&comp.Status,
		&comp.ApprovalStatus,
		&comp.EmailVerified,
		&comp.EmailVerificationToken,
		&tokenExpiresAt,
		&comp.Plan,
		&comp.ParticipationType,
		&teamMinSize,
		&teamMaxSize,
		&comp.WardenID,
		&comp.WardenEmail,
		&comp.OrganizerName,
		&comp.OrganizerEmail,
		&comp.Organization,
		&comp.ContactPhone,
		&comp.MaxWaves,
		&comp.MaxInstances,
		&comp.CheatDetectionEnabled,
		&comp.WebhookEnabled,
		&comp.DataExportEnabled,
		&comp.MailServiceEnabled,
		&comp.CustomThemeAccess,
		&comp.IPRestrictionEnabled,
		&comp.Banner,
		&comp.Rules,
		&comp.DynamicScoring,
		&comp.ScoreboardVisibility,
		&tags,
		&comp.CreatedAt,
		&comp.UpdatedAt,
	)
	if err != nil {
		return nil, err
	}

	if tokenExpiresAt != nil {
		comp.TokenExpiresAt = *tokenExpiresAt
	}
	comp.TeamMinSize = int(teamMinSize)
	comp.TeamMaxSize = int(teamMaxSize)
	comp.TeamSize = int(teamMaxSize)
	comp.Tags = tags

	return &comp, nil
}
