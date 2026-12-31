package warden

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/ExoQuest/exoquest-competition-config-backend-go/internal/database"
	"github.com/ExoQuest/exoquest-competition-config-backend-go/internal/mailer"
	"github.com/ExoQuest/exoquest-competition-config-backend-go/internal/models"
	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

type CreateHostRequestPayload struct {
	Title                 string    `json:"title"`
	Description           string    `json:"description"`
	Slug                  string    `json:"slug"`
	Plan                  string    `json:"plan"`
	ParticipationType     string    `json:"participationType"`
	TeamBased             *bool     `json:"teamBased"`
	TeamSize              int       `json:"teamSize"`
	MaxTeamSize           int       `json:"maxTeamSize"`
	Rules                 string    `json:"rules"`
	DynamicScoring        *bool     `json:"dynamicScoring"`
	Visibility            string    `json:"visibility"`
	Banner                string    `json:"banner"`
	Tags                  []string  `json:"tags"`
	StartTime             time.Time `json:"startTime"`
	EndTime               time.Time `json:"endTime"`
	OrganizerName         string    `json:"organizerName"`
	OrganizerEmail        string    `json:"organizerEmail"`
	Organization          string    `json:"organization"`
	ContactPhone          string    `json:"contactPhone"`
	MaxWaves              int       `json:"maxWaves"`
	MaxInstances          int       `json:"maxInstances"`
	CheatDetectionEnabled *bool     `json:"cheatDetectionEnabled"`
	WebhookEnabled        *bool     `json:"webhookEnabled"`
	DataExportEnabled     *bool     `json:"dataExportEnabled"`
	MailServiceEnabled    *bool     `json:"mailServiceEnabled"`
	CustomThemeAccess     *bool     `json:"customThemeAccess"`
	IPRestrictionEnabled  *bool     `json:"ipRestrictionEnabled"`
}

// SubmitHostRequest handles initial competition creation from localhost:3002/host
// @Summary      Submit Competition Host Request
// @Tags         competitions
// @Accept       json
// @Produce      json
// @Param        request body map[string]interface{} true "Request payload"
// @Success      200 {object} map[string]interface{} "Success response"
// @Router       /competitions/request [post]
func SubmitHostRequest(c *fiber.Ctx) error {
	var payload CreateHostRequestPayload
	if err := c.BodyParser(&payload); err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "Invalid request payload"})
	}

	title := strings.TrimSpace(payload.Title)
	if title == "" {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "Competition title is required"})
	}

	orgEmail := strings.ToLower(strings.TrimSpace(payload.OrganizerEmail))
	if orgEmail == "" || !strings.Contains(orgEmail, "@") {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "A valid organizer email address is required"})
	}

	orgName := strings.TrimSpace(payload.OrganizerName)
	if orgName == "" {
		orgName = "Tournament Host"
	}

	now := time.Now().UTC()

	// Past date validation: start time cannot be in the past
	if payload.StartTime.IsZero() {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "Start time is required"})
	}
	if payload.StartTime.Before(now.Add(-5 * time.Minute)) {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "Competition start time cannot be in the past. Please select the current time or a future date/time."})
	}

	// End time validation: must be strictly after start time
	if payload.EndTime.IsZero() {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "End time is required"})
	}
	if payload.EndTime.Before(payload.StartTime) || payload.EndTime.Equal(payload.StartTime) {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "End time must be after the start time."})
	}

	// Duration plan limits check
	plan := strings.ToLower(strings.TrimSpace(payload.Plan))
	if plan == "" {
		plan = "basic"
	}

	maxDurationHours := 10.0
	if plan == "pro" {
		maxDurationHours = 50.0
	} else if plan == "enterprise" {
		maxDurationHours = 100.0
	}

	eventDurationHours := payload.EndTime.Sub(payload.StartTime).Hours()
	if eventDurationHours < 1.0 {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{
			"message": "Competition duration must be at least 1 hour.",
		})
	}
	if eventDurationHours > maxDurationHours {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{
			"message": "Scheduled event duration exceeds the validity limit for the selected plan tier. Please adjust dates or upgrade your plan.",
		})
	}

	// Slug normalization
	slug := strings.ToLower(strings.TrimSpace(payload.Slug))
	if slug == "" {
		slug = strings.ToLower(strings.ReplaceAll(title, " ", "-"))
	}
	// Sanitize slug
	slug = strings.Map(func(r rune) rune {
		if (r >= 'a' && r <= 'z') || (r >= '0' && r <= '9') || r == '-' {
			return r
		}
		return -1
	}, slug)

	// Check slug uniqueness
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	var count int
	if database.CompPool != nil {
		_ = database.CompPool.QueryRow(ctx, "SELECT COUNT(*) FROM competition.competitions WHERE slug = $1", slug).Scan(&count)
		if count > 0 {
			slug = fmt.Sprintf("%s-%s", slug, uuid.NewString()[:6])
		}
	}

	// Participation type & team size
	partType := strings.ToLower(strings.TrimSpace(payload.ParticipationType))
	if partType == "" {
		if payload.TeamBased != nil && *payload.TeamBased {
			partType = "team"
		} else {
			partType = "individual"
		}
	}
	teamSize := payload.TeamSize
	if teamSize <= 0 && payload.MaxTeamSize > 0 {
		teamSize = payload.MaxTeamSize
	}
	if partType == "team" && teamSize < 2 {
		teamSize = 4
	} else if partType == "individual" {
		teamSize = 1
	}

	// Quotas
	maxWaves := payload.MaxWaves
	if maxWaves <= 0 {
		if plan == "basic" {
			maxWaves = 2
		} else if plan == "pro" {
			maxWaves = 10
		} else {
			maxWaves = 25
		}
	}

	maxInstances := payload.MaxInstances
	if maxInstances <= 0 {
		if plan == "basic" {
			maxInstances = 10
		} else if plan == "pro" {
			maxInstances = 25
		} else {
			maxInstances = 50
		}
	}

	dynScoring := true
	if payload.DynamicScoring != nil {
		dynScoring = *payload.DynamicScoring
	}

	// Optional logged-in user context
	userID, _ := c.Locals("userId").(string)

	token := uuid.NewString()
	compID := uuid.NewString()
	primaryDomain := fmt.Sprintf("%s.exoquest.dev", slug)

	tags := payload.Tags
	if tags == nil {
		tags = []string{}
	}

	newComp := models.Competition{
		ID:                     compID,
		Title:                  title,
		Slug:                   slug,
		Description:            payload.Description,
		PrimaryDomain:          primaryDomain,
		StartTime:              payload.StartTime,
		EndTime:                payload.EndTime,
		Status:                 "pending_email_verification",
		ApprovalStatus:         "pending",
		EmailVerified:          false,
		EmailVerificationToken: token,
		TokenExpiresAt:         now.Add(24 * time.Hour),
		Plan:                   plan,
		ParticipationType:      partType,
		TeamSize:               teamSize,
		TeamMinSize:            1,
		TeamMaxSize:            teamSize,
		WardenID:               userID,
		WardenEmail:            orgEmail,
		OrganizerName:          orgName,
		OrganizerEmail:         orgEmail,
		Organization:           payload.Organization,
		ContactPhone:           payload.ContactPhone,
		MaxWaves:               maxWaves,
		MaxInstances:           maxInstances,
		CheatDetectionEnabled:  plan != "basic",
		WebhookEnabled:         plan != "basic",
		DataExportEnabled:      plan != "basic",
		MailServiceEnabled:     plan != "basic",
		CustomThemeAccess:      plan == "enterprise",
		IPRestrictionEnabled:   plan == "enterprise",
		Banner:                 payload.Banner,
		Rules:                  payload.Rules,
		DynamicScoring:         dynScoring,
		ScoreboardVisibility:   "public",
		Visibility:             "public",
		Tags:                   tags,
		CreatedAt:              now,
		UpdatedAt:              now,
	}

	insertSQL := `
		INSERT INTO competition.competitions (
			id, title, slug, description, primary_domain, starts_at, ends_at,
			status, approval_status, email_verified, email_verification_token, token_expires_at,
			plan, participation_mode, team_min_size, team_max_size,
			warden_id, warden_email, organizer_name, organizer_email, organization, contact_phone,
			max_waves, max_instances, cheat_detection_enabled, webhook_enabled, data_export_enabled,
			mail_service_enabled, custom_theme_access, ip_restriction_enabled, banner_url, rules,
			dynamic_scoring, scoreboard_visibility, tags, created_at, updated_at
		) VALUES (
			$1, $2, $3, $4, $5, $6, $7,
			$8, $9, $10, $11, $12,
			$13, $14, $15, $16,
			$17, $18, $19, $20, $21, $22,
			$23, $24, $25, $26, $27,
			$28, $29, $30, $31, $32,
			$33, $34, $35, $36, $37
		);
	`

	_, err := database.CompPool.Exec(
		ctx, insertSQL,
		newComp.ID, newComp.Title, newComp.Slug, newComp.Description, newComp.PrimaryDomain,
		newComp.StartTime, newComp.EndTime, newComp.Status, newComp.ApprovalStatus,
		newComp.EmailVerified, newComp.EmailVerificationToken, newComp.TokenExpiresAt,
		newComp.Plan, newComp.ParticipationType, int16(newComp.TeamMinSize), int16(newComp.TeamMaxSize),
		newComp.WardenID, newComp.WardenEmail, newComp.OrganizerName, newComp.OrganizerEmail,
		newComp.Organization, newComp.ContactPhone, newComp.MaxWaves, newComp.MaxInstances,
		newComp.CheatDetectionEnabled, newComp.WebhookEnabled, newComp.DataExportEnabled,
		newComp.MailServiceEnabled, newComp.CustomThemeAccess, newComp.IPRestrictionEnabled,
		newComp.Banner, newComp.Rules, newComp.DynamicScoring, newComp.ScoreboardVisibility,
		newComp.Tags, newComp.CreatedAt, newComp.UpdatedAt,
	)
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{
			"message": "Failed to create competition application in database: " + err.Error(),
		})
	}

	_, _ = database.CompPool.Exec(ctx, `UPDATE competition.competitions SET request_status = 'pending_email_verification' WHERE id = $1::uuid`, newComp.ID)

	// Dispatch verification email to Organizer
	mailer.SendCompetitionVerificationEmail(&newComp, token)

	return c.Status(fiber.StatusCreated).JSON(fiber.Map{
		"success":        true,
		"status":         "pending_email_verification",
		"message":        "Competition application dispatched! A verification email has been sent to your inbox.",
		"competition":    newComp,
		"competitionId":  newComp.ID,
		"slug":           newComp.Slug,
		"organizerEmail": newComp.OrganizerEmail,
	})
}

// VerifyCompetitionEmailToken verifies the token from the user's email link
// @Summary      Verify Competition Email Token
// @Tags         competitions
// @Accept       json
// @Produce      json
// @Param        request body map[string]interface{} true "Request payload"
// @Success      200 {object} map[string]interface{} "Success response"
// @Router       /competitions/verify-email-token [post]
func VerifyCompetitionEmailToken(c *fiber.Ctx) error {
	var body struct {
		Token string `json:"token"`
	}
	_ = c.BodyParser(&body)

	token := strings.TrimSpace(body.Token)
	if token == "" {
		token = strings.TrimSpace(c.Query("token"))
	}
	if token == "" {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "Verification token is required"})
	}

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	findQuery := `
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
		WHERE email_verification_token = $1
		LIMIT 1;
	`
	comp, err := scanCompetitionRow(database.CompPool.QueryRow(ctx, findQuery, token))
	if err != nil {
		return c.Status(fiber.StatusNotFound).JSON(fiber.Map{
			"message": "Invalid or expired verification token. If your link has expired, please request a new verification link.",
		})
	}

	hostToken, _ := signAdminHostToken(comp.ID)

	// If already verified, return 200 OK idempotently
	if comp.EmailVerified {
		return c.JSON(fiber.Map{
			"success":         true,
			"alreadyVerified": true,
			"requestStatus":   "pending_review",
			"hostToken":       hostToken,
			"message":         "Email is already verified! Your tournament application is queued for administrator review.",
			"competition":     comp,
		})
	}

	now := time.Now().UTC()
	if !comp.TokenExpiresAt.IsZero() && comp.TokenExpiresAt.Before(now) {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{
			"message": "This verification link has expired (24h validity window). Please request a new verification email.",
		})
	}

	updateQuery := `
		UPDATE competition.competitions
		SET email_verified = true, status = 'pending_approval', approval_status = 'pending',
			request_status = 'pending_review', email_verification_token = NULL, updated_at = NOW()
		WHERE id = $1::uuid AND email_verification_token = $2
		RETURNING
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
			COALESCE(tags, '{}'), created_at, updated_at;
	`
	updatedComp, err := scanCompetitionRow(database.CompPool.QueryRow(ctx, updateQuery, comp.ID, token))
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{
				"message": "Invalid or used verification token.",
			})
		}
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{
			"message": "Failed to update verification status in database: " + err.Error(),
		})
	}

	// Notify administrator that a verified application is ready for review
	mailer.SendCompetitionVerifiedAdminAlert(updatedComp)

	return c.JSON(fiber.Map{
		"success":       true,
		"requestStatus": "pending_review",
		"hostToken":     hostToken,
		"message":       "Email verified successfully! Your application is now queued for administrator review.",
		"competition":   updatedComp,
	})
}

// ResendCompetitionVerification resends the verification email
// @Summary      Resend Competition Verification Email
// @Tags         competitions
// @Accept       json
// @Produce      json
// @Param        request body map[string]interface{} true "Request payload"
// @Success      200 {object} map[string]interface{} "Success response"
// @Router       /competitions/resend-verification [post]
func ResendCompetitionVerification(c *fiber.Ctx) error {
	var body struct {
		CompetitionID string `json:"competitionId"`
		Email         string `json:"email"`
	}
	if err := c.BodyParser(&body); err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "Competition ID or email is required"})
	}

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	findQuery := `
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
		WHERE (id::text = $1 OR LOWER(organizer_email) = LOWER($2)) AND email_verified = false
		LIMIT 1;
	`
	comp, err := scanCompetitionRow(database.CompPool.QueryRow(ctx, findQuery, strings.TrimSpace(body.CompetitionID), strings.TrimSpace(body.Email)))
	if err != nil {
		return c.Status(fiber.StatusNotFound).JSON(fiber.Map{
			"message": "No pending unverified application found for this identifier.",
		})
	}

	newToken := uuid.NewString()
	now := time.Now().UTC()

	_, _ = database.CompPool.Exec(ctx, `
		UPDATE competition.competitions
		SET email_verification_token = $1, token_expires_at = $2, updated_at = NOW()
		WHERE id = $3
	`, newToken, now.Add(24*time.Hour), comp.ID)

	mailer.SendCompetitionVerificationEmail(comp, newToken)

	return c.JSON(fiber.Map{
		"success": true,
		"message": "A fresh verification link has been dispatched to your email address.",
	})
}
