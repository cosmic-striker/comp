package warden

import (
	"context"
	"encoding/json"
	"fmt"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/ExoQuest/exoquest-competition-config-backend-go/internal/database"
	"github.com/ExoQuest/exoquest-competition-config-backend-go/internal/mailer"
	"github.com/ExoQuest/exoquest-competition-config-backend-go/internal/models"
	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"
)

var reservedSubdomains = map[string]bool{
	"api": true, "admin": true, "superadmin": true, "app": true, "auth": true,
	"mail": true, "status": true, "cdn": true, "static": true, "dev": true,
	"www": true, "learn": true, "writeup": true, "competitions": true, "public": true,
}

var slugRegex = regexp.MustCompile(`^[a-z0-9][a-z0-9-]{0,28}[a-z0-9]$`)

func sanitizeSlug(raw string) string {
	s := strings.ToLower(strings.TrimSpace(raw))
	var b strings.Builder
	lastDash := false
	for _, r := range s {
		if (r >= 'a' && r <= 'z') || (r >= '0' && r <= '9') {
			b.WriteRune(r)
			lastDash = false
		} else if !lastDash && b.Len() > 0 {
			b.WriteRune('-')
			lastDash = true
		}
	}
	res := strings.Trim(b.String(), "-")
	if res == "" {
		res = "item"
	}
	return res
}

func parseMemoryToBytes(mem string) int64 {
	s := strings.ToLower(strings.TrimSpace(mem))
	if s == "" {
		return 512 * 1024 * 1024
	}
	mult := int64(1)
	if strings.HasSuffix(s, "g") || strings.HasSuffix(s, "gb") {
		mult = 1024 * 1024 * 1024
		s = strings.TrimRight(s, "gb")
	} else if strings.HasSuffix(s, "m") || strings.HasSuffix(s, "mb") {
		mult = 1024 * 1024
		s = strings.TrimRight(s, "mb")
	} else if strings.HasSuffix(s, "k") || strings.HasSuffix(s, "kb") {
		mult = 1024
		s = strings.TrimRight(s, "kb")
	}
	n, err := strconv.ParseInt(strings.TrimSpace(s), 10, 64)
	if err != nil || n <= 0 {
		return 512 * 1024 * 1024
	}
	return n * mult
}

func formatBytesToMemory(bytes int64) string {
	if bytes <= 0 {
		return "512m"
	}
	if bytes%(1024*1024*1024) == 0 {
		return fmt.Sprintf("%dg", bytes/(1024*1024*1024))
	}
	return fmt.Sprintf("%dm", bytes/(1024*1024))
}

func normalizeDifficulty(diff string) string {
	switch strings.ToUpper(strings.TrimSpace(diff)) {
	case "EASY":
		return "EASY"
	case "HARD":
		return "HARD"
	case "INSANE":
		return "INSANE"
	default:
		return "MEDIUM"
	}
}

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
			"message":   "The subdomain is reserved by the platform.",
		})
	}

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	var count int64
	if database.CompPool != nil {
		_ = database.CompPool.QueryRow(ctx, `SELECT COUNT(*) FROM competition.competitions WHERE lower(slug) = lower($1)`, rawSlug).Scan(&count)
	}
	if count > 0 {
		return c.JSON(fiber.Map{
			"available": false,
			"message":   "This subdomain is already taken by another competition.",
		})
	}

	return c.JSON(fiber.Map{
		"available": true,
		"slug":      rawSlug,
		"domain":    fmt.Sprintf("%s.exoquest.dev", rawSlug),
	})
}

// @Summary      Create Warden Competition
// @Tags         warden competitions
// @Security     BearerAuth
// @Accept       json
// @Produce      json
// @Param        request body map[string]interface{} true "Request payload"
// @Success      200 {object} map[string]interface{} "Success response"
// @Router       /warden/competitions [post]
func CreateCompetition(c *fiber.Ctx) error {
	userID, _ := c.Locals("userId").(string)
	userEmail, _ := c.Locals("userEmail").(string)
	if userID == "" {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"message": "Authentication required"})
	}

	var payload struct {
		Title                 string    `json:"title"`
		Slug                  string    `json:"slug"`
		Description           string    `json:"description"`
		StartTime             time.Time `json:"startTime"`
		EndTime               time.Time `json:"endTime"`
		Plan                  string    `json:"plan"`
		ParticipationType     string    `json:"participationType"`
		TeamBased             *bool     `json:"teamBased"`
		TeamSize              int       `json:"teamSize"`
		MaxTeamSize           int       `json:"maxTeamSize"`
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
		Banner                string    `json:"banner"`
		Rules                 string    `json:"rules"`
		DynamicScoring        *bool     `json:"dynamicScoring"`
		Visibility            string    `json:"visibility"`
		Tags                  []string  `json:"tags"`
	}

	if err := c.BodyParser(&payload); err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "Invalid competition payload"})
	}

	if strings.TrimSpace(payload.Title) == "" {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "Competition title is required"})
	}

	nowCheck := time.Now().UTC()
	if !payload.StartTime.IsZero() && payload.StartTime.Before(nowCheck.Add(-5*time.Minute)) {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{
			"message": "Competition start time cannot be in the past. Please select the current or a future time.",
		})
	}
	if !payload.EndTime.IsZero() && !payload.StartTime.IsZero() {
		if payload.EndTime.Before(payload.StartTime) || payload.EndTime.Equal(payload.StartTime) {
			return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{
				"message": "End time must be after the start time.",
			})
		}
		if payload.EndTime.Sub(payload.StartTime).Hours() < 1.0 {
			return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{
				"message": "Competition duration must be at least 1 hour.",
			})
		}
	}

	participationType := strings.ToLower(strings.TrimSpace(payload.ParticipationType))
	if participationType == "" {
		if payload.TeamBased != nil {
			if *payload.TeamBased {
				participationType = "team"
			} else {
				participationType = "individual"
			}
		} else {
			participationType = "team"
		}
	}
	if participationType != "individual" && participationType != "team" {
		participationType = "team"
	}

	teamSize := payload.TeamSize
	if teamSize <= 0 && payload.MaxTeamSize > 0 {
		teamSize = payload.MaxTeamSize
	}
	if participationType == "team" {
		if teamSize < 2 {
			teamSize = 4
		}
	} else {
		teamSize = 1
	}

	slug := sanitizeSlug(payload.Slug)
	if strings.TrimSpace(payload.Slug) == "" {
		slug = sanitizeSlug(payload.Title)
	}

	plan := strings.ToLower(strings.TrimSpace(payload.Plan))
	if plan == "" {
		plan = "pro"
	}

	dynScoring := true
	if payload.DynamicScoring != nil {
		dynScoring = *payload.DynamicScoring
	}

	visibility := payload.Visibility
	if visibility == "" {
		visibility = "public"
	}

	orgEmail := strings.TrimSpace(payload.OrganizerEmail)
	if orgEmail == "" {
		orgEmail = userEmail
	}
	if orgEmail == "" {
		orgEmail = "organizer@exoquest.dev"
	}

	orgName := strings.TrimSpace(payload.OrganizerName)
	if orgName == "" {
		orgName = "Competition Organizer"
	}

	now := time.Now().UTC()
	newComp := models.Competition{
		ID:                uuid.NewString(),
		Title:             payload.Title,
		Slug:              slug,
		PrimaryDomain:     slug + ".exoquest.dev",
		Description:       payload.Description,
		StartTime:         payload.StartTime,
		EndTime:           payload.EndTime,
		Status:            "pending_approval",
		ApprovalStatus:    "pending",
		Plan:              plan,
		ParticipationType: participationType,
		TeamSize:          teamSize,
		WardenID:          userID,
		WardenEmail:       orgEmail,
		OrganizerName:     orgName,
		OrganizerEmail:    orgEmail,
		Organization:      payload.Organization,
		ContactPhone:      payload.ContactPhone,
		Banner:            payload.Banner,
		Rules:             payload.Rules,
		DynamicScoring:    dynScoring,
		Visibility:        visibility,
		FlagFormat:        "EXOQ",
		Tags:              payload.Tags,
		CreatedAt:         now,
		UpdatedAt:         now,
	}

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	if database.CompPool == nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Database pool not initialized"})
	}

	// organizer_id references the legacy competition.organizers table. Only set it
	// when the caller actually maps to a row there; organizer/staff accounts created
	// by the Competition product live in organizer_credentials / competition_staff.
	var organizerID string
	_ = database.CompPool.QueryRow(ctx, `SELECT id::text FROM competition.organizers WHERE id::text = $1`, userID).Scan(&organizerID)

	_, err := database.CompPool.Exec(ctx, `
		INSERT INTO competition.competitions (
			id, organizer_id, title, slug, description, primary_domain, banner_url, starts_at, ends_at,
			status, plan, participation_mode, team_max_size, is_public, approval_status,
			flag_format, created_at, updated_at,
			warden_id, warden_email, organizer_name, organizer_email, organization, contact_phone, dynamic_scoring
		) VALUES (
			$1::uuid, NULLIF($2, '')::uuid, $3, $4, $5, $6, $7, $8, $9,
			$10, $11, $12, $13, $14, $15,
			$16, $17, $18,
			$19, $20, $21, $22, $23, $24, $25
		)
	`, newComp.ID, organizerID, newComp.Title, newComp.Slug, newComp.Description, newComp.PrimaryDomain, newComp.Banner,
		newComp.StartTime, newComp.EndTime, newComp.Status, newComp.Plan,
		newComp.ParticipationType, newComp.TeamSize, newComp.Visibility == "public",
		newComp.ApprovalStatus, newComp.FlagFormat, now, now,
		newComp.WardenID, newComp.WardenEmail, newComp.OrganizerName, newComp.OrganizerEmail,
		newComp.Organization, newComp.ContactPhone, newComp.DynamicScoring)
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Failed to create competition: " + err.Error()})
	}

	mailer.SendCompetitionRequestNotification(&newComp)
	if newComp.OrganizerEmail != "" {
		mailer.SendCompetitionSubmissionConfirmation(&newComp)
	}

	return c.Status(fiber.StatusCreated).JSON(fiber.Map{
		"success":        true,
		"status":         "pending_approval",
		"approvalStatus": "pending",
		"message":        "Competition hosting request successfully submitted.",
		"competition":    newComp,
		"id":             newComp.ID,
		"slug":           newComp.Slug,
		"title":          newComp.Title,
	})
}

// @Summary      List My Competitions
// @Tags         warden competitions
// @Security     BearerAuth
// @Produce      json
// @Success      200 {object} map[string]interface{} "Success response"
// @Router       /warden/my-competitions [get]
func GetMyCompetitions(c *fiber.Ctx) error {
	userID, ok := c.Locals("userId").(string)
	if !ok || userID == "" {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"message": "Authentication required"})
	}
	userEmail, _ := c.Locals("userEmail").(string)

	if database.CompPool == nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Database pool not initialized"})
	}

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	rows, err := database.CompPool.Query(ctx, `
		SELECT DISTINCT c.id::text, COALESCE(c.organizer_id::text, ''), c.title, c.slug,
		       COALESCE(c.description, ''), COALESCE(c.banner_url, ''), COALESCE(c.favicon_url, ''),
		       COALESCE(c.flag_format, 'EXOQ'), COALESCE(c.primary_domain, ''),
		       c.starts_at, c.ends_at, c.status, COALESCE(c.plan, 'pro'),
		       c.participation_mode, COALESCE(c.team_max_size, 4), c.is_public,
		       COALESCE(c.approval_status, 'approved'), c.created_at, c.updated_at
		FROM competition.competitions c
		LEFT JOIN competition.competition_staff cs ON cs.competition_id = c.id
		WHERE c.organizer_id::text = $1
		   OR cs.id::text = $1
		   OR cs.core_user_id::text = $1
		   OR (NULLIF($2, '') IS NOT NULL AND lower(cs.email) = lower($2))
		   OR EXISTS (
		       SELECT 1 FROM competition.organizer_credentials oc
		       WHERE oc.competition_id = c.id
		         AND COALESCE(oc.status, 'active') = 'active'
		         AND (
		             oc.id::text = $1
		             OR (NULLIF($2, '') IS NOT NULL AND lower(oc.email) = lower($2))
		         )
		   )
		ORDER BY c.created_at DESC
		LIMIT 100
	`, userID, userEmail)
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Failed to fetch competitions"})
	}
	defer rows.Close()

	list := []models.Competition{}
	for rows.Next() {
		var comp models.Competition
		var mode, primaryDomain string
		var isPublic bool
		if err := rows.Scan(
			&comp.ID, &comp.WardenID, &comp.Title, &comp.Slug,
			&comp.Description, &comp.Banner, &comp.FaviconURL,
			&comp.FlagFormat, &primaryDomain,
			&comp.StartTime, &comp.EndTime, &comp.Status, &comp.Plan,
			&mode, &comp.TeamSize, &isPublic,
			&comp.ApprovalStatus, &comp.CreatedAt, &comp.UpdatedAt,
		); err != nil {
			continue
		}
		if mode == "individual" {
			comp.ParticipationType = "individual"
		} else {
			comp.ParticipationType = "team"
		}
		if isPublic {
			comp.Visibility = "public"
		} else {
			comp.Visibility = "private"
		}
		list = append(list, comp)
	}

	return c.JSON(list)
}

// @Summary      Get Warden Competition
// @Tags         warden competitions
// @Security     BearerAuth
// @Produce      json
// @Param        id path string true "Competition ID"
// @Success      200 {object} map[string]interface{} "Success response"
// @Router       /warden/competitions/{id} [get]
func GetCompetition(c *fiber.Ctx) error {
	id := c.Params("id")
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	hasAccess, comp, err := CheckWardenOrStaffAccessWithContext(c, id, "organizer", "warden", "moderator")
	if err != nil || comp == nil {
		return c.Status(fiber.StatusNotFound).JSON(fiber.Map{"message": "Competition not found"})
	}
	if !hasAccess {
		return c.Status(fiber.StatusForbidden).JSON(fiber.Map{"message": "Access denied: Staff privileges required"})
	}

	// Load rules & dynamicScoring from competition_settings if present
	var rules string
	var dynScoring bool = true
	if err := database.CompPool.QueryRow(ctx, `
		SELECT COALESCE(rules_markdown, ''), COALESCE(dynamic_scoring_enabled, true)
		FROM competition.competition_settings
		WHERE competition_id = $1::uuid
	`, comp.ID).Scan(&rules, &dynScoring); err == nil {
		comp.Rules = rules
		comp.DynamicScoring = dynScoring
	} else {
		comp.DynamicScoring = true
	}

	var totalChals, totalSolves, totalWaves, totalTeams, antiCheatAlerts int64
	_ = database.CompPool.QueryRow(ctx, `SELECT COUNT(*) FROM competition.challenges WHERE competition_id = $1::uuid AND status != 'REMOVED'`, comp.ID).Scan(&totalChals)
	_ = database.CompPool.QueryRow(ctx, `SELECT COUNT(*) FROM competition.submissions WHERE competition_id = $1::uuid AND result_code = 'CORRECT'`, comp.ID).Scan(&totalSolves)
	_ = database.CompPool.QueryRow(ctx, `SELECT COUNT(*) FROM competition.waves WHERE competition_id = $1::uuid`, comp.ID).Scan(&totalWaves)
	_ = database.CompPool.QueryRow(ctx, `SELECT COUNT(*) FROM competition.teams WHERE competition_id = $1::uuid`, comp.ID).Scan(&totalTeams)
	_ = database.CompPool.QueryRow(ctx, `SELECT COUNT(*) FROM competition.cheat_logs WHERE competition_id = $1::uuid`, comp.ID).Scan(&antiCheatAlerts)

	stats := fiber.Map{
		"totalChallenges":   totalChals,
		"totalSolves":       totalSolves,
		"totalWaves":        totalWaves,
		"totalTeams":        totalTeams,
		"totalParticipants": totalTeams * int64(comp.TeamSize),
		"antiCheatAlerts":   antiCheatAlerts,
	}

	return c.JSON(fiber.Map{
		"competition":       comp,
		"stats":             stats,
		"id":                comp.ID,
		"title":             comp.Title,
		"slug":              comp.Slug,
		"description":       comp.Description,
		"status":            comp.Status,
		"plan":              comp.Plan,
		"startTime":         comp.StartTime,
		"endTime":           comp.EndTime,
		"participationType": comp.ParticipationType,
		"teamSize":          comp.TeamSize,
		"wardenId":          comp.WardenID,
		"rules":             comp.Rules,
		"dynamicScoring":    comp.DynamicScoring,
		"visibility":        comp.Visibility,
		"banner":            comp.Banner,
		"faviconUrl":        comp.FaviconURL,
		"flagFormat":        comp.FlagFormat,
		"tags":              comp.Tags,
	})
}

// @Summary      Update Warden Competition
// @Tags         warden competitions
// @Security     BearerAuth
// @Accept       json
// @Produce      json
// @Param        id path string true "Competition ID"
// @Param        request body map[string]interface{} true "Request payload"
// @Success      200 {object} map[string]interface{} "Success response"
// @Router       /warden/competitions/{id} [patch]
func PatchCompetition(c *fiber.Ctx) error {
	userID, ok := c.Locals("userId").(string)
	if !ok || userID == "" {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"message": "Authentication required"})
	}

	id := c.Params("id")
	var body map[string]any
	if err := c.BodyParser(&body); err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "Invalid body"})
	}

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	authorized, existing, err := CheckWardenOrStaffAccessWithContext(c, id, "organizer", "warden")
	if err != nil || !authorized || existing == nil {
		return c.Status(fiber.StatusForbidden).JSON(fiber.Map{"message": "Access denied: Organizer or Warden privileges required"})
	}

	title := existing.Title
	if v, ok := body["title"].(string); ok && strings.TrimSpace(v) != "" {
		title = strings.TrimSpace(v)
	}
	description := existing.Description
	if v, ok := body["description"].(string); ok {
		description = v
	}
	banner := existing.Banner
	if v, ok := body["banner"].(string); ok {
		banner = v
	}
	faviconURL := existing.FaviconURL
	if v, ok := body["faviconUrl"].(string); ok {
		faviconURL = strings.TrimSpace(v)
	}
	flagFormat := existing.FlagFormat
	if flagFormat == "" {
		flagFormat = "EXOQ"
	}
	if v, ok := body["flagFormat"].(string); ok {
		clean := strings.TrimSpace(v)
		clean = strings.TrimSuffix(clean, "{")
		clean = strings.TrimSuffix(clean, "{}")
		if clean != "" {
			flagFormat = clean
		}
	}
	startTime := existing.StartTime
	if v, ok := body["startTime"].(string); ok && v != "" {
		if parsed, err := time.Parse(time.RFC3339, v); err == nil {
			startTime = parsed
		}
	}
	endTime := existing.EndTime
	if v, ok := body["endTime"].(string); ok && v != "" {
		if parsed, err := time.Parse(time.RFC3339, v); err == nil {
			endTime = parsed
		}
	}
	isPublic := existing.Visibility == "public"
	if v, ok := body["visibility"].(string); ok {
		isPublic = strings.EqualFold(v, "public")
	}
	partMode := existing.ParticipationType
	if v, ok := body["participationType"].(string); ok && (v == "team" || v == "individual") {
		partMode = v
	}
	teamSize := existing.TeamSize
	if v, ok := body["teamSize"].(float64); ok && int(v) > 0 {
		teamSize = int(v)
	}
	status := existing.Status
	if v, ok := body["status"].(string); ok && v != "" {
		status = v
	}

	_, err = database.CompPool.Exec(ctx, `
		UPDATE competition.competitions
		SET title = $2,
		    description = $3,
		    banner_url = $4,
		    favicon_url = NULLIF($5, ''),
		    flag_format = $6,
		    starts_at = $7,
		    ends_at = $8,
		    is_public = $9,
		    participation_mode = $10,
		    team_max_size = $11,
		    status = $12,
		    updated_at = NOW()
		WHERE id = $1::uuid
	`, existing.ID, title, description, banner, faviconURL, flagFormat, startTime, endTime, isPublic, partMode, teamSize, status)
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Failed to update competition: " + err.Error()})
	}

	// Upsert competition_settings if rules or dynamicScoring provided
	_, hasRules := body["rules"]
	_, hasDyn := body["dynamicScoring"]
	if hasRules || hasDyn {
		rulesStr, _ := body["rules"].(string)
		dynVal := true
		if dv, ok := body["dynamicScoring"].(bool); ok {
			dynVal = dv
		}
		_, _ = database.CompPool.Exec(ctx, `
			INSERT INTO competition.competition_settings (competition_id, rules_markdown, dynamic_scoring_enabled, updated_at)
			VALUES ($1::uuid, $2, $3, NOW())
			ON CONFLICT (competition_id) DO UPDATE SET
				rules_markdown = CASE WHEN $4 THEN EXCLUDED.rules_markdown ELSE competition.competition_settings.rules_markdown END,
				dynamic_scoring_enabled = CASE WHEN $5 THEN EXCLUDED.dynamic_scoring_enabled ELSE competition.competition_settings.dynamic_scoring_enabled END,
				updated_at = NOW()
		`, existing.ID, rulesStr, dynVal, hasRules, hasDyn)
	}

	updated, err := loadPgCompetition(ctx, existing.ID)
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Failed to reload competition"})
	}
	return c.JSON(updated)
}

// @Summary      List Competition Challenges
// @Tags         warden challenges
// @Security     BearerAuth
// @Produce      json
// @Param        id path string true "Competition ID"
// @Success      200 {object} map[string]interface{} "Success response"
// @Router       /warden/competitions/{id}/challenges [get]
func GetChallenges(c *fiber.Ctx) error {
	id := c.Params("id")
	ctx, cancel := context.WithTimeout(context.Background(), 8*time.Second)
	defer cancel()

	hasAccess, comp, err := CheckWardenOrStaffAccessWithContext(c, id, "organizer", "warden")
	if err != nil || comp == nil {
		return c.Status(fiber.StatusNotFound).JSON(fiber.Map{"message": "Competition not found"})
	}
	if !hasAccess {
		return c.Status(fiber.StatusForbidden).JSON(fiber.Map{"message": "Access denied: Organizer or Warden privileges required"})
	}

	rows, err := database.CompPool.Query(ctx, `
		SELECT c.id::text, c.title, c.slug, c.category, c.status, c.created_at, c.updated_at,
		       COALESCE(cv.difficulty, 'MEDIUM'), COALESCE(cv.description_markdown, ''),
		       COALESCE(cv.base_points, 100), COALESCE(cv.minimum_points, 100), COALESCE(cv.decay_rate, 10),
		       COALESCE(cv.version_number, 1), COALESCE(cv.runtime_config, '{}'::jsonb),
		       COALESCE(cr.image_uri, ''), COALESCE(cr.container_port, 0),
		       COALESCE(cr.cpu_limit, 0.5), COALESCE(cr.memory_limit_bytes, 536870912),
		       COALESCE(cr.ttl_seconds, 3600),
		       (cr.challenge_id IS NOT NULL) AS has_runtime,
		       COALESCE((SELECT json_agg(flag_hash)::text FROM competition.challenge_flags WHERE challenge_id = c.id AND is_active = true), '[]'),
		       COALESCE((SELECT json_agg(json_build_object('id', id::text, 'text', content_markdown, 'cost', point_cost) ORDER BY hint_order ASC)::text FROM competition.challenge_hints WHERE challenge_id = c.id), '[]'),
		       COALESCE((SELECT json_agg(json_build_object('name', display_name, 'size', 0, 'url', COALESCE(external_url, storage_key, '')))::text FROM competition.challenge_resources WHERE challenge_id = c.id), '[]')
		FROM competition.challenges c
		LEFT JOIN LATERAL (
			SELECT difficulty, description_markdown, base_points, minimum_points, decay_rate, version_number, runtime_config
			FROM competition.challenge_versions
			WHERE challenge_id = c.id
			ORDER BY version_number DESC
			LIMIT 1
		) cv ON true
		LEFT JOIN competition.challenge_runtime cr ON cr.challenge_id = c.id
		WHERE c.competition_id = $1::uuid AND c.status != 'REMOVED'
		ORDER BY c.created_at ASC
	`, comp.ID)
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Failed to fetch challenges: " + err.Error()})
	}
	defer rows.Close()

	list := []models.Challenge{}
	for rows.Next() {
		var ch models.Challenge
		var status, diff, runtimeCfgRaw, imageURI, flagsJSON, hintsJSON, resJSON string
		var memBytes int64
		var ttlSec int
		var hasRuntime bool
		if err := rows.Scan(
			&ch.ID, &ch.Title, &ch.Slug, &ch.Category, &status, &ch.CreatedAt, &ch.UpdatedAt,
			&diff, &ch.Description,
			&ch.Points, &ch.MinPoints, &ch.Decay,
			&ch.CurrentVersion, &runtimeCfgRaw,
			&imageURI, &ch.DockerPort,
			&ch.CPULimit, &memBytes, &ttlSec, &hasRuntime,
			&flagsJSON, &hintsJSON, &resJSON,
		); err != nil {
			continue
		}
		ch.CompetitionID = comp.ID
		ch.InitialPoints = ch.Points
		ch.Difficulty = strings.ToLower(diff)
		ch.Active = strings.EqualFold(status, "ACTIVE")
		ch.HasInstance = hasRuntime
		ch.DockerImage = imageURI
		ch.MemoryLimit = formatBytesToMemory(memBytes)
		ch.InstanceTtlMinutes = ttlSec / 60

		var rtCfg map[string]any
		if err := json.Unmarshal([]byte(runtimeCfgRaw), &rtCfg); err == nil {
			if v, ok := rtCfg["author"].(string); ok {
				ch.Author = v
			}
			if v, ok := rtCfg["hasInstance"].(bool); ok && v {
				ch.HasInstance = true
			}
			if v, ok := rtCfg["dockerTarUploadId"].(string); ok {
				ch.DockerTarUploadId = v
			}
			if v, ok := rtCfg["containerProtocol"].(string); ok {
				ch.ContainerProtocol = v
			}
			if v, ok := rtCfg["connectionType"].(string); ok {
				ch.ConnectionType = v
			}
			if v, ok := rtCfg["sshUser"].(string); ok {
				ch.SSHUser = v
			}
			if v, ok := rtCfg["storageLimit"].(string); ok {
				ch.StorageLimit = v
			}
			if v, ok := rtCfg["maxRenews"].(float64); ok {
				ch.MaxRenews = int(v)
			}
			if v, ok := rtCfg["isCaseSensitive"].(bool); ok {
				ch.IsCaseSensitive = v
			}
			if rawTags, ok := rtCfg["tags"].([]any); ok {
				for _, t := range rawTags {
					if ts, ok := t.(string); ok {
						ch.Tags = append(ch.Tags, ts)
					}
				}
			}
		}

		if err := json.Unmarshal([]byte(flagsJSON), &ch.Flags); err == nil && len(ch.Flags) > 0 {
			ch.Flag = ch.Flags[0]
		}
		if err := json.Unmarshal([]byte(hintsJSON), &ch.DetailedHints); err == nil {
			for _, hi := range ch.DetailedHints {
				ch.Hints = append(ch.Hints, hi.Text)
			}
		}
		_ = json.Unmarshal([]byte(resJSON), &ch.Attachments)

		list = append(list, ch)
	}

	return c.JSON(list)
}

// @Summary      Create Competition Challenge
// @Tags         warden challenges
// @Security     BearerAuth
// @Accept       json
// @Produce      json
// @Param        id path string true "Competition ID"
// @Param        request body map[string]interface{} true "Request payload"
// @Success      200 {object} map[string]interface{} "Success response"
// @Router       /warden/competitions/{id}/challenges [post]
func CreateChallenge(c *fiber.Ctx) error {
	userID, ok := c.Locals("userId").(string)
	if !ok || userID == "" {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"message": "Authentication required"})
	}

	id := c.Params("id")
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	authorized, comp, err := CheckWardenOrStaffAccessWithContext(c, id, "organizer", "warden")
	if err != nil || !authorized || comp == nil {
		return c.Status(fiber.StatusForbidden).JSON(fiber.Map{"message": "Access denied: Organizer or Warden privileges required"})
	}

	var req models.Challenge
	if err := c.BodyParser(&req); err != nil || strings.TrimSpace(req.Title) == "" {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "Valid challenge title is required"})
	}

	now := time.Now().UTC()
	req.ID = uuid.NewString()
	req.CompetitionID = comp.ID
	req.CreatedAt = now
	req.UpdatedAt = now
	if req.Category == "" {
		req.Category = "Web"
	}

	baseSlug := sanitizeSlug(req.Slug)
	if strings.TrimSpace(req.Slug) == "" {
		baseSlug = sanitizeSlug(req.Title)
	}
	req.Slug = fmt.Sprintf("%s-%s", baseSlug, req.ID[:6])

	status := "ACTIVE"
	if !req.Active {
		status = "HIDDEN"
	}
	diff := normalizeDifficulty(req.Difficulty)

	basePts := req.InitialPoints
	if basePts <= 0 {
		basePts = req.Points
	}
	if basePts <= 0 {
		basePts = 100
	}
	minPts := req.MinPoints
	if minPts <= 0 {
		minPts = basePts
	}
	decay := req.Decay
	if decay <= 0 {
		decay = 10
	}
	req.Points = basePts
	req.InitialPoints = basePts
	req.MinPoints = minPts
	req.Decay = decay

	tx, err := database.CompPool.Begin(ctx)
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Failed to start transaction"})
	}
	defer tx.Rollback(ctx)

	_, err = tx.Exec(ctx, `
		INSERT INTO competition.challenges (id, competition_id, slug, title, category, status, created_at, updated_at)
		VALUES ($1::uuid, $2::uuid, $3, $4, $5, $6, $7, $8)
	`, req.ID, comp.ID, req.Slug, strings.TrimSpace(req.Title), req.Category, status, now, now)
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Failed to insert challenge: " + err.Error()})
	}

	hasInstance := req.HasInstance || strings.TrimSpace(req.DockerImage) != "" || strings.TrimSpace(req.DockerTarUploadId) != ""
	req.HasInstance = hasInstance

	rtCfgBytes, _ := json.Marshal(fiber.Map{
		"author":            req.Author,
		"tags":              req.Tags,
		"hasInstance":       hasInstance,
		"dockerTarUploadId": req.DockerTarUploadId,
		"containerProtocol": req.ContainerProtocol,
		"connectionType":    req.ConnectionType,
		"sshUser":           req.SSHUser,
		"storageLimit":      req.StorageLimit,
		"maxRenews":         req.MaxRenews,
		"isCaseSensitive":   req.IsCaseSensitive,
	})

	verID := uuid.NewString()
	_, err = tx.Exec(ctx, `
		INSERT INTO competition.challenge_versions (
			id, challenge_id, version_number, difficulty, description_markdown,
			base_points, minimum_points, decay_rate, runtime_config, created_at
		) VALUES ($1::uuid, $2::uuid, 1, $3, $4, $5, $6, $7, $8::jsonb, $9)
	`, verID, req.ID, diff, req.Description, basePts, minPts, decay, string(rtCfgBytes), now)
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Failed to insert challenge version: " + err.Error()})
	}

	// Insert flags
	flagSet := map[string]bool{}
	var allFlags []string
	if strings.TrimSpace(req.Flag) != "" {
		f := strings.TrimSpace(req.Flag)
		flagSet[f] = true
		allFlags = append(allFlags, f)
	}
	for _, f := range req.Flags {
		cf := strings.TrimSpace(f)
		if cf != "" && !flagSet[cf] {
			flagSet[cf] = true
			allFlags = append(allFlags, cf)
		}
	}
	for _, f := range allFlags {
		_, err = tx.Exec(ctx, `
			INSERT INTO competition.challenge_flags (id, challenge_id, flag_type, flag_hash, is_active, created_at)
			VALUES ($1::uuid, $2::uuid, 'STATIC', $3, true, $4)
		`, uuid.NewString(), req.ID, f, now)
		if err != nil {
			return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Failed to save challenge flag: " + err.Error()})
		}
	}

	// Insert Docker runtime if enabled
	if hasInstance {
		imageURI := strings.TrimSpace(req.DockerImage)
		if imageURI == "" && strings.TrimSpace(req.DockerTarUploadId) != "" {
			imageURI = "tar://" + strings.TrimSpace(req.DockerTarUploadId)
		}
		if imageURI == "" {
			imageURI = "alpine:latest"
		}
		port := req.DockerPort
		if port <= 0 {
			port = 80
		}
		cpu := req.CPULimit
		if cpu <= 0 {
			cpu = 0.5
		}
		memBytes := parseMemoryToBytes(req.MemoryLimit)
		ttlSec := req.InstanceTtlMinutes * 60
		if ttlSec <= 0 {
			ttlSec = 3600
		}
		_, err = tx.Exec(ctx, `
			INSERT INTO competition.challenge_runtime (
				challenge_id, image_uri, container_port, cpu_limit, memory_limit_bytes, ttl_seconds
			) VALUES ($1::uuid, $2, $3, $4, $5, $6)
		`, req.ID, imageURI, port, cpu, memBytes, ttlSec)
		if err != nil {
			return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Failed to save Docker runtime config: " + err.Error()})
		}
	}

	// Insert hints
	if len(req.DetailedHints) > 0 {
		for idx, h := range req.DetailedHints {
			if strings.TrimSpace(h.Text) == "" {
				continue
			}
			_, err = tx.Exec(ctx, `
				INSERT INTO competition.challenge_hints (id, challenge_id, hint_order, content_markdown, point_cost, point_penalty)
				VALUES ($1::uuid, $2::uuid, $3, $4, $5, $5)
			`, uuid.NewString(), req.ID, idx+1, h.Text, h.Cost)
			if err != nil {
				return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Failed to save challenge hint: " + err.Error()})
			}
		}
	} else {
		for idx, h := range req.Hints {
			if strings.TrimSpace(h) == "" {
				continue
			}
			_, err = tx.Exec(ctx, `
				INSERT INTO competition.challenge_hints (id, challenge_id, hint_order, content_markdown, point_cost, point_penalty)
				VALUES ($1::uuid, $2::uuid, $3, $4, 0, 0)
			`, uuid.NewString(), req.ID, idx+1, h)
			if err != nil {
				return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Failed to save challenge hint: " + err.Error()})
			}
		}
	}

	// Insert attachments
	for _, att := range req.Attachments {
		if strings.TrimSpace(att.Name) == "" && strings.TrimSpace(att.URL) == "" {
			continue
		}
		resName := att.Name
		if strings.TrimSpace(resName) == "" {
			resName = "attachment"
		}
		_, err = tx.Exec(ctx, `
			INSERT INTO competition.challenge_resources (id, challenge_id, display_name, resource_type, external_url, created_at)
			VALUES ($1::uuid, $2::uuid, $3, 'ATTACHMENT', $4, $5)
		`, uuid.NewString(), req.ID, resName, att.URL, now)
		if err != nil {
			return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Failed to save challenge attachment: " + err.Error()})
		}
	}

	if err := tx.Commit(ctx); err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Failed to commit challenge"})
	}

	return c.Status(fiber.StatusCreated).JSON(req)
}

// @Summary      Update Competition Challenge
// @Tags         warden challenges
// @Security     BearerAuth
// @Accept       json
// @Produce      json
// @Param        id path string true "Competition ID"
// @Param        challengeId path string true "Challenge ID"
// @Param        request body map[string]interface{} true "Request payload"
// @Success      200 {object} map[string]interface{} "Success response"
// @Router       /warden/competitions/{id}/challenges/{challengeId} [patch]
func PatchChallenge(c *fiber.Ctx) error {
	userID, ok := c.Locals("userId").(string)
	if !ok || userID == "" {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"message": "Authentication required"})
	}

	chID := c.Params("challengeId")
	var body map[string]any
	if err := c.BodyParser(&body); err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "Invalid body"})
	}

	ctx, cancel := context.WithTimeout(context.Background(), 8*time.Second)
	defer cancel()

	var compID, curTitle, curCategory, curStatus string
	err := database.CompPool.QueryRow(ctx, `
		SELECT competition_id::text, title, category, status
		FROM competition.challenges
		WHERE id::text = $1
	`, chID).Scan(&compID, &curTitle, &curCategory, &curStatus)
	if err != nil {
		return c.Status(fiber.StatusNotFound).JSON(fiber.Map{"message": "Challenge not found"})
	}

	authorized, _, authErr := CheckWardenOrStaffAccessWithContext(c, compID, "organizer", "warden")
	if authErr != nil || !authorized {
		return c.Status(fiber.StatusForbidden).JSON(fiber.Map{"message": "Access denied: Organizer or Warden privileges required"})
	}

	if v, ok := body["title"].(string); ok && strings.TrimSpace(v) != "" {
		curTitle = strings.TrimSpace(v)
	}
	if v, ok := body["category"].(string); ok && strings.TrimSpace(v) != "" {
		curCategory = strings.TrimSpace(v)
	}
	if v, ok := body["active"].(bool); ok {
		if v {
			curStatus = "ACTIVE"
		} else {
			curStatus = "HIDDEN"
		}
	}

	_, err = database.CompPool.Exec(ctx, `
		UPDATE competition.challenges
		SET title = $2, category = $3, status = $4, updated_at = NOW()
		WHERE id = $1::uuid
	`, chID, curTitle, curCategory, curStatus)
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Failed to update challenge"})
	}

	// Update latest challenge version if relevant fields are present
	var verID, curDiff, curDesc, rtRaw string
	var curBase, curMin, curDecay int
	if err := database.CompPool.QueryRow(ctx, `
		SELECT id::text, difficulty, description_markdown, base_points, minimum_points, decay_rate, COALESCE(runtime_config::text, '{}')
		FROM competition.challenge_versions
		WHERE challenge_id = $1::uuid
		ORDER BY version_number DESC
		LIMIT 1
	`, chID).Scan(&verID, &curDiff, &curDesc, &curBase, &curMin, &curDecay, &rtRaw); err == nil {
		if v, ok := body["difficulty"].(string); ok {
			curDiff = normalizeDifficulty(v)
		}
		if v, ok := body["description"].(string); ok {
			curDesc = v
		}
		if v, ok := body["initialPoints"].(float64); ok && int(v) > 0 {
			curBase = int(v)
		} else if v, ok := body["points"].(float64); ok && int(v) > 0 {
			curBase = int(v)
		}
		if v, ok := body["minPoints"].(float64); ok && int(v) > 0 {
			curMin = int(v)
		}
		if v, ok := body["decay"].(float64); ok && int(v) > 0 {
			curDecay = int(v)
		}

		rtCfg := map[string]any{}
		_ = json.Unmarshal([]byte(rtRaw), &rtCfg)
		for _, k := range []string{"author", "tags", "hasInstance", "dockerTarUploadId", "containerProtocol", "connectionType", "sshUser", "storageLimit", "maxRenews", "isCaseSensitive"} {
			if val, exists := body[k]; exists {
				rtCfg[k] = val
			}
		}
		rtBytes, _ := json.Marshal(rtCfg)

		_, _ = database.CompPool.Exec(ctx, `
			UPDATE competition.challenge_versions
			SET difficulty = $2, description_markdown = $3, base_points = $4, minimum_points = $5, decay_rate = $6, runtime_config = $7::jsonb
			WHERE id = $1::uuid
		`, verID, curDiff, curDesc, curBase, curMin, curDecay, string(rtBytes))
	}

	// Update flag if provided
	if flagStr, ok := body["flag"].(string); ok && strings.TrimSpace(flagStr) != "" {
		_, _ = database.CompPool.Exec(ctx, `DELETE FROM competition.challenge_flags WHERE challenge_id = $1::uuid`, chID)
		_, _ = database.CompPool.Exec(ctx, `
			INSERT INTO competition.challenge_flags (id, challenge_id, flag_type, flag_hash, is_active, created_at)
			VALUES ($1::uuid, $2::uuid, 'STATIC', $3, true, NOW())
		`, uuid.NewString(), chID, strings.TrimSpace(flagStr))
	}

	// Update Docker runtime if provided
	if hasInst, ok := body["hasInstance"].(bool); ok {
		if !hasInst {
			_, _ = database.CompPool.Exec(ctx, `DELETE FROM competition.challenge_runtime WHERE challenge_id = $1::uuid`, chID)
		} else {
			img, _ := body["dockerImage"].(string)
			tarID, _ := body["dockerTarUploadId"].(string)
			if img == "" && tarID != "" {
				img = "tar://" + tarID
			}
			if img == "" {
				img = "alpine:latest"
			}
			port := 80
			if p, ok := body["dockerPort"].(float64); ok && int(p) > 0 {
				port = int(p)
			}
			cpu := 0.5
			if cVal, ok := body["cpuLimit"].(float64); ok && cVal > 0 {
				cpu = cVal
			}
			memStr, _ := body["memoryLimit"].(string)
			memBytes := parseMemoryToBytes(memStr)
			ttlSec := 3600
			if tVal, ok := body["instanceTtlMinutes"].(float64); ok && int(tVal) > 0 {
				ttlSec = int(tVal) * 60
			}
			_, _ = database.CompPool.Exec(ctx, `
				INSERT INTO competition.challenge_runtime (challenge_id, image_uri, container_port, cpu_limit, memory_limit_bytes, ttl_seconds)
				VALUES ($1::uuid, $2, $3, $4, $5, $6)
				ON CONFLICT (challenge_id) DO UPDATE SET
					image_uri = EXCLUDED.image_uri,
					container_port = EXCLUDED.container_port,
					cpu_limit = EXCLUDED.cpu_limit,
					memory_limit_bytes = EXCLUDED.memory_limit_bytes,
					ttl_seconds = EXCLUDED.ttl_seconds
			`, chID, img, port, cpu, memBytes, ttlSec)
		}
	}

	return c.JSON(fiber.Map{"message": "Challenge updated successfully"})
}

// @Summary      Delete Competition Challenge
// @Tags         warden challenges
// @Security     BearerAuth
// @Produce      json
// @Param        id path string true "Competition ID"
// @Param        challengeId path string true "Challenge ID"
// @Success      200 {object} map[string]interface{} "Success response"
// @Router       /warden/competitions/{id}/challenges/{challengeId} [delete]
func DeleteChallenge(c *fiber.Ctx) error {
	userID, ok := c.Locals("userId").(string)
	if !ok || userID == "" {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"message": "Authentication required"})
	}

	chID := c.Params("challengeId")
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	var compID string
	err := database.CompPool.QueryRow(ctx, `SELECT competition_id::text FROM competition.challenges WHERE id::text = $1`, chID).Scan(&compID)
	if err != nil {
		return c.Status(fiber.StatusNotFound).JSON(fiber.Map{"message": "Challenge not found"})
	}

	authorized, _, authErr := CheckWardenOrStaffAccessWithContext(c, compID, "organizer", "warden")
	if authErr != nil || !authorized {
		return c.Status(fiber.StatusForbidden).JSON(fiber.Map{"message": "Access denied: Organizer or Warden privileges required"})
	}

	_, err = database.CompPool.Exec(ctx, `DELETE FROM competition.challenges WHERE id = $1::uuid`, chID)
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Failed to delete challenge"})
	}

	return c.JSON(fiber.Map{"message": "Challenge deleted"})
}

// @Summary      List Competition Waves
// @Tags         warden waves
// @Security     BearerAuth
// @Produce      json
// @Param        id path string true "Competition ID"
// @Success      200 {object} map[string]interface{} "Success response"
// @Router       /warden/competitions/{id}/waves [get]
func GetWaves(c *fiber.Ctx) error {
	id := c.Params("id")
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	hasAccess, comp, err := CheckWardenOrStaffAccessWithContext(c, id, "organizer", "warden")
	if err != nil || comp == nil {
		return c.Status(fiber.StatusNotFound).JSON(fiber.Map{"message": "Competition not found"})
	}
	if !hasAccess {
		return c.Status(fiber.StatusForbidden).JSON(fiber.Map{"message": "Access denied: Organizer or Warden privileges required"})
	}

	rows, err := database.CompPool.Query(ctx, `
		SELECT w.id::text, w.wave_number, COALESCE(NULLIF(w.name, ''), w.title, 'Wave ' || w.wave_number::text),
		       COALESCE(w.publish_at, w.release_at), COALESCE(w.is_published, false), w.status, w.created_at,
		       COALESCE((SELECT json_agg(wc.challenge_id::text)::text FROM competition.wave_challenges wc WHERE wc.wave_id = w.id), '[]')
		FROM competition.waves w
		WHERE w.competition_id = $1::uuid
		ORDER BY w.wave_number ASC, w.created_at ASC
	`, comp.ID)
	if err != nil {
		return c.JSON([]any{})
	}
	defer rows.Close()

	waves := []models.CompetitionWave{}
	for rows.Next() {
		var w models.CompetitionWave
		var status, chIDsJSON string
		if err := rows.Scan(&w.ID, &w.WaveNumber, &w.Name, &w.PublishAt, &w.Published, &status, &w.CreatedAt, &chIDsJSON); err != nil {
			continue
		}
		w.CompetitionID = comp.ID
		w.Title = w.Name
		w.ChallengeIDs = []string{}
		_ = json.Unmarshal([]byte(chIDsJSON), &w.ChallengeIDs)

		waves = append(waves, w)
	}

	return c.JSON(waves)
}

// @Summary      Create Competition Wave
// @Tags         warden waves
// @Security     BearerAuth
// @Accept       json
// @Produce      json
// @Param        id path string true "Competition ID"
// @Param        request body map[string]interface{} true "Request payload"
// @Success      200 {object} map[string]interface{} "Success response"
// @Router       /warden/competitions/{id}/waves [post]
func CreateWave(c *fiber.Ctx) error {
	userID, ok := c.Locals("userId").(string)
	if !ok || userID == "" {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"message": "Authentication required"})
	}

	id := c.Params("id")
	var req struct {
		Name         string   `json:"name"`
		Title        string   `json:"title"`
		PublishAt    string   `json:"publishAt"`
		ReleaseAt    string   `json:"releaseAt"`
		ChallengeIDs []string `json:"challengeIds"`
	}
	if err := c.BodyParser(&req); err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "Invalid wave payload"})
	}

	ctx, cancel := context.WithTimeout(context.Background(), 8*time.Second)
	defer cancel()

	authorized, comp, err := CheckWardenOrStaffAccessWithContext(c, id, "organizer", "warden")
	if err != nil || !authorized || comp == nil {
		return c.Status(fiber.StatusForbidden).JSON(fiber.Map{"message": "Access denied: Organizer or Warden privileges required"})
	}

	waveName := strings.TrimSpace(req.Name)
	if waveName == "" {
		waveName = strings.TrimSpace(req.Title)
	}

	var nextWaveNum int
	_ = database.CompPool.QueryRow(ctx, `SELECT COALESCE(MAX(wave_number), 0) + 1 FROM competition.waves WHERE competition_id = $1::uuid`, comp.ID).Scan(&nextWaveNum)
	if waveName == "" {
		waveName = fmt.Sprintf("Wave %d", nextWaveNum)
	}

	pubStr := strings.TrimSpace(req.PublishAt)
	if pubStr == "" {
		pubStr = strings.TrimSpace(req.ReleaseAt)
	}
	publishAt := time.Now().UTC()
	if pubStr != "" {
		if parsed, pErr := time.Parse(time.RFC3339, pubStr); pErr == nil {
			publishAt = parsed.UTC()
		} else if parsed, pErr := time.Parse("2006-01-02T15:04", pubStr); pErr == nil {
			publishAt = parsed.UTC()
		}
	}

	isPublished := !publishAt.After(time.Now().UTC())
	status := "scheduled"
	if isPublished {
		status = "published"
	}

	waveID := uuid.NewString()
	now := time.Now().UTC()

	tx, err := database.CompPool.Begin(ctx)
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Failed to start transaction"})
	}
	defer tx.Rollback(ctx)

	_, err = tx.Exec(ctx, `
		INSERT INTO competition.waves (
			id, competition_id, wave_number, title, name, release_at, publish_at, is_published, status, created_at
		) VALUES (
			$1::uuid, $2::uuid, $3, $4, $4, $5, $5, $6, $7, $8
		)
	`, waveID, comp.ID, nextWaveNum, waveName, publishAt, isPublished, status, now)
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Failed to create wave: " + err.Error()})
	}

	linked := []string{}
	for _, cid := range req.ChallengeIDs {
		cid = strings.TrimSpace(cid)
		if cid == "" {
			continue
		}
		_, lErr := tx.Exec(ctx, `
			INSERT INTO competition.wave_challenges (wave_id, challenge_id)
			VALUES ($1::uuid, $2::uuid)
			ON CONFLICT DO NOTHING
		`, waveID, cid)
		if lErr == nil {
			linked = append(linked, cid)
		}
	}

	if err := tx.Commit(ctx); err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Failed to save wave"})
	}

	return c.Status(fiber.StatusCreated).JSON(models.CompetitionWave{
		ID:            waveID,
		CompetitionID: comp.ID,
		WaveNumber:    nextWaveNum,
		Name:          waveName,
		Title:         waveName,
		PublishAt:     publishAt,
		Published:     isPublished,
		ChallengeIDs:  linked,
		CreatedAt:     now,
	})
}

// @Summary      Delete Competition Wave
// @Tags         warden waves
// @Security     BearerAuth
// @Produce      json
// @Param        id path string true "Competition ID"
// @Param        waveId path string true "Wave ID"
// @Success      200 {object} map[string]interface{} "Success response"
// @Router       /warden/competitions/{id}/waves/{waveId} [delete]
func DeleteWave(c *fiber.Ctx) error {
	userID, ok := c.Locals("userId").(string)
	if !ok || userID == "" {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"message": "Authentication required"})
	}

	waveID := c.Params("waveId")
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	var compID string
	err := database.CompPool.QueryRow(ctx, `SELECT competition_id::text FROM competition.waves WHERE id::text = $1`, waveID).Scan(&compID)
	if err != nil {
		return c.Status(fiber.StatusNotFound).JSON(fiber.Map{"message": "Wave not found"})
	}

	authorized, _, authErr := CheckWardenOrStaffAccessWithContext(c, compID, "organizer", "warden")
	if authErr != nil || !authorized {
		return c.Status(fiber.StatusForbidden).JSON(fiber.Map{"message": "Access denied: Organizer or Warden privileges required"})
	}

	_, err = database.CompPool.Exec(ctx, `DELETE FROM competition.waves WHERE id = $1::uuid`, waveID)
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Failed to delete wave"})
	}

	return c.JSON(fiber.Map{"message": "Wave deleted"})
}

// @Summary      List Competition Announcements
// @Tags         warden announcements
// @Security     BearerAuth
// @Produce      json
// @Param        id path string true "Competition ID"
// @Success      200 {object} map[string]interface{} "Success response"
// @Router       /warden/competitions/{id}/announcements [get]
func GetAnnouncements(c *fiber.Ctx) error {
	id := c.Params("id")
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	hasAccess, comp, err := CheckWardenOrStaffAccessWithContext(c, id, "organizer", "warden")
	if err != nil || comp == nil {
		return c.Status(fiber.StatusNotFound).JSON(fiber.Map{"message": "Competition not found"})
	}
	if !hasAccess {
		return c.Status(fiber.StatusForbidden).JSON(fiber.Map{"message": "Access denied: Organizer or Warden privileges required"})
	}

	rows, err := database.CompPool.Query(ctx, `
		SELECT id::text, title, body_markdown, visibility, created_at
		FROM competition.announcements
		WHERE competition_id = $1::uuid
		ORDER BY created_at DESC
	`, comp.ID)
	if err != nil {
		return c.JSON([]any{})
	}
	defer rows.Close()

	list := []fiber.Map{}
	for rows.Next() {
		var aid, title, body, vis string
		var createdAt time.Time
		if err := rows.Scan(&aid, &title, &body, &vis, &createdAt); err != nil {
			continue
		}
		list = append(list, fiber.Map{
			"id":            aid,
			"competitionId": comp.ID,
			"title":         title,
			"message":       body,
			"content":       body,
			"type":          "toast",
			"visibility":    vis,
			"createdAt":     createdAt,
		})
	}

	return c.JSON(list)
}

// @Summary      Create Competition Announcement
// @Tags         warden announcements
// @Security     BearerAuth
// @Accept       json
// @Produce      json
// @Param        id path string true "Competition ID"
// @Param        request body map[string]interface{} true "Request payload"
// @Success      200 {object} map[string]interface{} "Success response"
// @Router       /warden/competitions/{id}/announcements [post]
func CreateAnnouncement(c *fiber.Ctx) error {
	userID, ok := c.Locals("userId").(string)
	if !ok || userID == "" {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"message": "Authentication required"})
	}

	id := c.Params("id")
	var body map[string]any
	if err := c.BodyParser(&body); err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "Invalid announcement"})
	}

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	authorized, comp, authErr := CheckWardenOrStaffAccessWithContext(c, id, "organizer", "warden")
	if authErr != nil || !authorized || comp == nil {
		return c.Status(fiber.StatusForbidden).JSON(fiber.Map{"message": "Access denied: Organizer or Warden privileges required"})
	}

	title, _ := body["title"].(string)
	if strings.TrimSpace(title) == "" {
		title = "Announcement"
	}
	msg, _ := body["message"].(string)
	if msg == "" {
		msg, _ = body["content"].(string)
	}
	vis := "participants"
	if v, ok := body["visibility"].(string); ok && (v == "public" || v == "participants") {
		vis = v
	}

	aid := uuid.NewString()
	now := time.Now().UTC()

	_, err := database.CompPool.Exec(ctx, `
		INSERT INTO competition.announcements (id, competition_id, title, body_markdown, visibility, created_by, created_at)
		VALUES ($1::uuid, $2::uuid, $3, $4, $5, $6::uuid, $7)
	`, aid, comp.ID, title, msg, vis, userID, now)
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Failed to create announcement: " + err.Error()})
	}

	annType, _ := body["type"].(string)
	annType = strings.ToLower(strings.TrimSpace(annType))
	if annType != "toast" && annType != "alert" && annType != "background" {
		annType = "toast"
	}

	return c.Status(fiber.StatusCreated).JSON(fiber.Map{
		"id":            aid,
		"competitionId": comp.ID,
		"title":         title,
		"message":       msg,
		"content":       msg,
		"type":          annType,
		"visibility":    vis,
		"createdAt":     now,
	})
}

// @Summary      Get Competition Anti-Cheat Settings
// @Tags         warden competitions
// @Security     BearerAuth
// @Produce      json
// @Param        id path string true "Competition ID"
// @Success      200 {object} map[string]interface{} "Success response"
// @Router       /warden/competitions/{id}/anti-cheat [get]
func GetAntiCheat(c *fiber.Ctx) error {
	userID, ok := c.Locals("userId").(string)
	if !ok || userID == "" {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"message": "Authentication required"})
	}

	id := c.Params("id")
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	authorized, comp, authErr := CheckWardenOrStaffAccessWithContext(c, id, "organizer", "warden")
	if authErr != nil || !authorized || comp == nil {
		return c.Status(fiber.StatusForbidden).JSON(fiber.Map{"message": "Access denied: Organizer or Warden privileges required"})
	}

	rows, err := database.CompPool.Query(ctx, `
		SELECT id::text, COALESCE(user_id, ''), COALESCE(reason, ''), COALESCE(severity, 'medium'), COALESCE(details, ''), created_at
		FROM competition.cheat_logs
		WHERE competition_id = $1::uuid
		ORDER BY created_at DESC
		LIMIT 200
	`, comp.ID)
	if err != nil {
		return c.JSON([]any{})
	}
	defer rows.Close()

	list := []fiber.Map{}
	for rows.Next() {
		var lid, uid, evType, sev, details string
		var createdAt time.Time
		if err := rows.Scan(&lid, &uid, &evType, &sev, &details, &createdAt); err == nil {
			list = append(list, fiber.Map{
				"id":        lid,
				"userId":    uid,
				"eventType": evType,
				"severity":  sev,
				"details":   details,
				"createdAt": createdAt,
			})
		}
	}

	return c.JSON(list)
}

// @Summary      Export Competition Data
// @Tags         warden competitions
// @Security     BearerAuth
// @Produce      json
// @Param        id path string true "Competition ID"
// @Success      200 {object} map[string]interface{} "Success response"
// @Router       /warden/competitions/{id}/export [get]
func ExportCompetitionData(c *fiber.Ctx) error {
	userID, ok := c.Locals("userId").(string)
	if !ok || userID == "" {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"message": "Authentication required"})
	}

	id := c.Params("id")

	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	authorized, comp, err := CheckWardenOrStaffAccessWithContext(c, id, "organizer", "warden")
	if err != nil || !authorized || comp == nil {
		return c.Status(fiber.StatusForbidden).JSON(fiber.Map{"message": "Access denied: Organizer or Warden privileges required"})
	}

	var challenges []fiber.Map
	if rows, err := database.CompPool.Query(ctx, `SELECT id::text, title, category, status FROM competition.challenges WHERE competition_id = $1::uuid`, comp.ID); err == nil {
		for rows.Next() {
			var cid, title, cat, st string
			if err := rows.Scan(&cid, &title, &cat, &st); err == nil {
				challenges = append(challenges, fiber.Map{"id": cid, "title": title, "category": cat, "status": st})
			}
		}
		rows.Close()
	}

	var waves []fiber.Map
	if rows, err := database.CompPool.Query(ctx, `SELECT id::text, wave_number, COALESCE(name, title), is_published FROM competition.waves WHERE competition_id = $1::uuid`, comp.ID); err == nil {
		for rows.Next() {
			var wid, wname string
			var wnum int
			var wpub bool
			if err := rows.Scan(&wid, &wnum, &wname, &wpub); err == nil {
				waves = append(waves, fiber.Map{"id": wid, "waveNumber": wnum, "name": wname, "published": wpub})
			}
		}
		rows.Close()
	}

	exportData := fiber.Map{
		"competition": comp,
		"challenges":  challenges,
		"waves":       waves,
		"exportedAt":  time.Now().UTC(),
	}

	filename := fmt.Sprintf("competition-%s-export.json", comp.Slug)
	c.Set("Content-Disposition", fmt.Sprintf("attachment; filename=%q", filename))
	c.Set("Content-Type", "application/json")
	return c.JSON(exportData)
}
