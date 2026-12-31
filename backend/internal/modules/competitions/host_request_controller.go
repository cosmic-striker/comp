package competitions

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"regexp"
	"strings"
	"time"

	"github.com/ExoQuest/exoquest-competition-backend-go/internal/database"
	"github.com/ExoQuest/exoquest-competition-backend-go/internal/mailer"
	"github.com/ExoQuest/exoquest-competition-backend-go/internal/models"
	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

type CreateHostRequestPayload struct {
	Title                 string    `json:"title"`
	Description           string    `json:"description"`
	Slug                  string    `json:"slug"`
	Plan                  string    `json:"plan"`
	PlanID                string    `json:"planId"`
	FeatureIDs            []string  `json:"featureIds"`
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

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	planKey := strings.ToLower(strings.TrimSpace(payload.Plan))
	if strings.TrimSpace(payload.PlanID) == "" && planKey == "" {
		planKey = "basic"
	}
	selection, err := resolveHostSelection(ctx, payload.PlanID, planKey, payload.FeatureIDs)
	if err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": err.Error()})
	}
	plan := selection.Plan.Key

	maxDurationHours := float64(selection.Plan.MaxDurationHours)
	if maxDurationHours <= 0 {
		maxDurationHours = 24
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
	if database.CompPool != nil {
		var count int
		_ = database.CompPool.QueryRow(ctx, `SELECT COUNT(*) FROM competition.competitions WHERE slug = $1;`, slug).Scan(&count)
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
	maxTeamSize := selection.Plan.MaxTeamSize
	if maxTeamSize <= 0 {
		maxTeamSize = 20
	}
	if partType == "team" {
		if teamSize < 2 {
			teamSize = 4
		}
		if teamSize > maxTeamSize {
			teamSize = maxTeamSize
		}
	} else {
		teamSize = 1
	}

	// Quotas are derived from the admin-configured plan, never trusted from the client.
	maxWaves := selection.Plan.MaxWaves
	if maxWaves <= 0 {
		maxWaves = 10
	}
	maxInstances := selection.Plan.MaxInstances
	if maxInstances <= 0 {
		maxInstances = 25
	}
	selectedKeys := map[string]bool{}
	for _, feature := range selection.Features {
		selectedKeys[feature.Key] = true
	}

	dynScoring := true
	if payload.DynamicScoring != nil {
		dynScoring = *payload.DynamicScoring
	}

	// Optional logged-in user context
	userID, _ := c.Locals("userId").(string)

	token := uuid.NewString()
	compID := uuid.New()
	compIDStr := compID.String()

	primaryDomain := fmt.Sprintf("%s.exoquest.dev", slug)
	tags := payload.Tags
	if tags == nil {
		tags = []string{}
	}

	newComp := models.Competition{
		ID:                     compIDStr,
		Title:                  title,
		Slug:                   slug,
		Description:            payload.Description,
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
		TeamMaxSize:            teamSize,
		WardenID:               userID,
		WardenEmail:            orgEmail,
		OrganizerName:          orgName,
		OrganizerEmail:         orgEmail,
		Organization:           payload.Organization,
		ContactPhone:           payload.ContactPhone,
		MaxWaves:               maxWaves,
		MaxInstances:           maxInstances,
		CheatDetectionEnabled:  selectedKeys["cheat_detection"],
		WebhookEnabled:         selectedKeys["webhooks"],
		DataExportEnabled:      selectedKeys["data_export"],
		MailServiceEnabled:     selectedKeys["mail_service"],
		CustomThemeAccess:      selectedKeys["custom_theme"],
		IPRestrictionEnabled:   selectedKeys["ip_restriction"],
		Banner:                 payload.Banner,
		Rules:                  payload.Rules,
		DynamicScoring:         dynScoring,
		Visibility:             "public",
		Tags:                   tags,
		CreatedAt:              now,
		UpdatedAt:              now,
	}

	if database.CompPool == nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{
			"message": "Failed to create competition application in database: connection unavailable",
		})
	}

	selectedJSON, err := json.Marshal(selection.Features)
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Failed to record selected features"})
	}

	_, err = database.CompPool.Exec(ctx, `
		INSERT INTO competition.competitions (
			id, title, slug, description, starts_at, ends_at, status, approval_status,
			email_verified, email_verification_token, token_expires_at, plan, participation_mode,
			team_min_size, team_max_size, warden_id, warden_email, organizer_name, organizer_email,
			organization, contact_phone, max_waves, max_instances, cheat_detection_enabled,
			webhook_enabled, data_export_enabled, mail_service_enabled, custom_theme_access,
			ip_restriction_enabled, banner_url, rules, dynamic_scoring, scoreboard_visibility,
			tags, primary_domain, created_at, updated_at, request_status, host_plan_id,
			host_plan_name, selected_features, total_price_cents
		) VALUES (
			$1, $2, $3, $4, $5, $6, $7, $8,
			$9, $10, $11, $12, $13,
			$14, $15, $16, $17, $18, $19,
			$20, $21, $22, $23, $24,
			$25, $26, $27, $28,
			$29, $30, $31, $32, $33,
			$34, $35, $36, $37,
			$38, $39, $40, $41, $42
		);
	`,
		compID, title, slug, payload.Description, payload.StartTime, payload.EndTime, "pending_email_verification", "pending",
		false, token, now.Add(24*time.Hour), plan, partType,
		1, teamSize, userID, orgEmail, orgName, orgEmail,
		payload.Organization, payload.ContactPhone, maxWaves, maxInstances, selectedKeys["cheat_detection"],
		selectedKeys["webhooks"], selectedKeys["data_export"], selectedKeys["mail_service"], selectedKeys["custom_theme"],
		selectedKeys["ip_restriction"], payload.Banner, payload.Rules, dynScoring, "public",
		tags, primaryDomain, now, now, "pending_email_verification", selection.Plan.ID,
		selection.Plan.Name, string(selectedJSON), selection.TotalPriceCents,
	)
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{
			"message": fmt.Sprintf("Failed to create competition application in database: %v", err),
		})
	}

	// Dispatch verification email to Organizer
	mailer.SendCompetitionVerificationEmail(&newComp, token)

	return c.Status(fiber.StatusCreated).JSON(fiber.Map{
		"success":         true,
		"status":          "pending_email_verification",
		"requestStatus":   "pending_email_verification",
		"planName":        selection.Plan.Name,
		"totalPriceCents": selection.TotalPriceCents,
		"message":         "Competition application dispatched! A verification email has been sent to your inbox.",
		"competition":     newComp,
		"competitionId":   newComp.ID,
		"slug":            newComp.Slug,
		"organizerEmail":  newComp.OrganizerEmail,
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

	if database.CompPool == nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Database not connected"})
	}

	query := `
		SELECT id, title, slug, COALESCE(description, ''), starts_at, ends_at, status,
		       COALESCE(approval_status, 'pending'), email_verified,
		       COALESCE(email_verification_token, ''), token_expires_at,
		       COALESCE(plan, 'basic'), participation_mode,
		       COALESCE(team_min_size, 1), COALESCE(team_max_size, 4),
		       COALESCE(warden_id, ''), COALESCE(warden_email, ''),
		       COALESCE(organizer_name, ''), COALESCE(organizer_email, ''),
		       COALESCE(organization, ''), COALESCE(contact_phone, ''),
		       COALESCE(banner_url, ''), COALESCE(rules, ''),
		       COALESCE(dynamic_scoring, true), created_at, updated_at
		FROM competition.competitions
		WHERE email_verification_token = $1
		LIMIT 1;
	`
	var comp models.Competition
	var minSize, maxSize int16
	var tokenExpiresAt *time.Time

	err := database.CompPool.QueryRow(ctx, query, token).Scan(
		&comp.ID, &comp.Title, &comp.Slug, &comp.Description, &comp.StartTime, &comp.EndTime, &comp.Status,
		&comp.ApprovalStatus, &comp.EmailVerified,
		&comp.EmailVerificationToken, &tokenExpiresAt,
		&comp.Plan, &comp.ParticipationType,
		&minSize, &maxSize,
		&comp.WardenID, &comp.WardenEmail,
		&comp.OrganizerName, &comp.OrganizerEmail,
		&comp.Organization, &comp.ContactPhone,
		&comp.Banner, &comp.Rules,
		&comp.DynamicScoring, &comp.CreatedAt, &comp.UpdatedAt,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return c.Status(fiber.StatusNotFound).JSON(fiber.Map{
				"message": "Invalid or expired verification token. If your link has expired, please request a new verification link.",
			})
		}
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Database query error"})
	}
	comp.TeamMinSize = int(minSize)
	comp.TeamMaxSize = int(maxSize)
	comp.TeamSize = int(maxSize)
	if tokenExpiresAt != nil {
		comp.TokenExpiresAt = *tokenExpiresAt
	}

	hostToken, tokenErr := signHostToken(comp.ID)
	if tokenErr != nil {
		log.Printf("[Competitions] host access token signing failed for %s: %v", comp.ID, tokenErr)
		hostToken = ""
	}

	// If already verified, return 200 OK idempotently
	if comp.EmailVerified {
		return c.JSON(fiber.Map{
			"success":         true,
			"alreadyVerified": true,
			"requestStatus":   effectiveRequestStatus(comp.Status, comp.ApprovalStatus, ""),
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

	// Update competition to pending_approval and mark verified
	cmdTag, err := database.CompPool.Exec(ctx, `
		UPDATE competition.competitions
		SET email_verified = TRUE, status = 'pending_approval', approval_status = 'pending',
			request_status = 'pending_review', email_verification_token = NULL, updated_at = $1
		WHERE id::text = $2 AND email_verification_token = $3;
	`, now, comp.ID, token)
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{
			"message": "Failed to update verification status in database",
		})
	}
	if cmdTag.RowsAffected() == 0 {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{
			"message": "Invalid or used verification token.",
		})
	}

	comp.EmailVerified = true
	comp.Status = "pending_approval"
	comp.ApprovalStatus = "pending"
	comp.EmailVerificationToken = ""
	comp.UpdatedAt = now

	// Notify administrator that a verified application is ready for review
	mailer.SendCompetitionVerifiedAdminAlert(&comp)

	return c.JSON(fiber.Map{
		"success":       true,
		"requestStatus": "pending_review",
		"hostToken":     hostToken,
		"message":       "Email verified successfully! Your application is now queued for administrator review.",
		"competition":   comp,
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

	if database.CompPool == nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Database not connected"})
	}

	query := `
		SELECT id, slug, title, COALESCE(organizer_email, ''), email_verified
		FROM competition.competitions
		WHERE (id::text = $1 OR LOWER(organizer_email) = $2) AND email_verified = FALSE
		LIMIT 1;
	`
	var comp models.Competition
	err := database.CompPool.QueryRow(ctx, query, body.CompetitionID, strings.ToLower(strings.TrimSpace(body.Email))).Scan(
		&comp.ID, &comp.Slug, &comp.Title, &comp.OrganizerEmail, &comp.EmailVerified,
	)
	if err != nil {
		return c.Status(fiber.StatusNotFound).JSON(fiber.Map{
			"message": "No pending unverified application found for this identifier.",
		})
	}

	newToken := uuid.NewString()
	now := time.Now().UTC()

	_, _ = database.CompPool.Exec(ctx, `
		UPDATE competition.competitions
		SET email_verification_token = $1, token_expires_at = $2, updated_at = $3
		WHERE id::text = $4;
	`, newToken, now.Add(24*time.Hour), now, comp.ID)

	comp.EmailVerificationToken = newToken
	mailer.SendCompetitionVerificationEmail(&comp, newToken)

	return c.JSON(fiber.Map{
		"success": true,
		"message": "A fresh verification link has been dispatched to your email address.",
	})
}

var (
	slugRegex          = regexp.MustCompile(`^[a-z0-9][a-z0-9-]{0,28}[a-z0-9]$`)
	reservedSubdomains = map[string]bool{
		"api": true, "admin": true, "app": true, "auth": true,
		"core": true, "static": true, "cdn": true, "dev": true,
		"staging": true, "prod": true, "portal": true, "arena": true,
		"billing": true, "warden": true, "practice": true, "root": true,
	}
)

// SubdomainCheck checks if a subdomain slug is available
// @Summary      Check Competition Subdomain Availability
// @Tags         competitions
// @Produce      json
// @Param        slug path string true "Competition subdomain slug"
// @Success      200 {object} map[string]interface{} "Success response"
// @Router       /competitions/subdomain-check/{slug} [get]
func SubdomainCheck(c *fiber.Ctx) error {
	rawSlug := strings.ToLower(strings.TrimSpace(c.Params("slug")))
	if !slugRegex.MatchString(rawSlug) {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{
			"available": false,
			"message":   "Slug must be 2-30 lowercase alphanumeric characters or hyphens, starting and ending with a letter or digit.",
		})
	}

	if reservedSubdomains[rawSlug] {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{
			"available": false,
			"message":   "This subdomain is reserved by the platform.",
		})
	}

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	if database.CompPool != nil {
		var count int
		err := database.CompPool.QueryRow(ctx, `SELECT COUNT(*) FROM competition.competitions WHERE slug = $1;`, rawSlug).Scan(&count)
		if err == nil && count > 0 {
			return c.JSON(fiber.Map{"available": false, "message": "This custom subdomain is already taken."})
		}
	}

	return c.JSON(fiber.Map{
		"available": true,
		"message":   rawSlug + ".exoquest.dev is available!",
	})
}
