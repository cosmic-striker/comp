package warden

import (
	"context"
	"crypto/aes"
	"crypto/cipher"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"io"
	"os"
	"strings"
	"time"

	"github.com/ExoQuest/exoquest-competition-config-backend-go/internal/database"
	"github.com/ExoQuest/exoquest-competition-config-backend-go/internal/models"
	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"
	"golang.org/x/crypto/bcrypt"
)

func encryptStaffSecret(plaintext string) string {
	raw := os.Getenv("STAFF_PASSWORD_ENC_KEY")
	if raw == "" || plaintext == "" {
		return ""
	}
	sum := sha256.Sum256([]byte(raw))
	block, err := aes.NewCipher(sum[:])
	if err != nil {
		return ""
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return ""
	}
	nonce := make([]byte, gcm.NonceSize())
	if _, err := io.ReadFull(rand.Reader, nonce); err != nil {
		return ""
	}
	ct := gcm.Seal(nonce, nonce, []byte(plaintext), nil)
	return "v1:" + base64.StdEncoding.EncodeToString(ct)
}

func loadPgCompetition(ctx context.Context, idOrSlug string) (*models.Competition, error) {
	if database.CompPool == nil {
		return nil, errors.New("database pool not initialized")
	}
	var c models.Competition
	var mode string
	var isPublic bool
	err := database.CompPool.QueryRow(ctx, `
		SELECT id::text, COALESCE(organizer_id::text, ''), title, slug,
		       COALESCE(description, ''), COALESCE(banner_url, ''), COALESCE(favicon_url, ''),
		       COALESCE(flag_format, 'EXOQ'), COALESCE(primary_domain, ''),
		       starts_at, ends_at, status, COALESCE(plan, 'pro'),
		       participation_mode, COALESCE(team_max_size, 4), is_public,
		       COALESCE(approval_status, 'approved'), created_at, updated_at
		FROM competition.competitions
		WHERE id::text = $1 OR lower(slug) = lower($1)
		LIMIT 1
	`, strings.TrimSpace(idOrSlug)).Scan(
		&c.ID, &c.OrganizerID, &c.Title, &c.Slug,
		&c.Description, &c.Banner, &c.FaviconURL,
		&c.FlagFormat, &c.PrimaryDomain,
		&c.StartTime, &c.EndTime, &c.Status, &c.Plan,
		&mode, &c.TeamMaxSize, &isPublic,
		&c.ApprovalStatus, &c.CreatedAt, &c.UpdatedAt,
	)
	if err != nil {
		return nil, err
	}
	c.ParticipationType = mode
	c.TeamSize = c.TeamMaxSize
	if isPublic {
		c.Visibility = "public"
	} else {
		c.Visibility = "private"
	}

	// Load rules & scoreboard settings if present
	var rules string
	var showScoreboard bool
	var sbVis string
	if sErr := database.CompPool.QueryRow(ctx, `
		SELECT COALESCE(rules_markdown, ''), show_scoreboard, scoreboard_visibility
		FROM competition.competition_settings
		WHERE competition_id = $1
	`, c.ID).Scan(&rules, &showScoreboard, &sbVis); sErr == nil {
		c.Rules = rules
		c.ScoreboardVisibility = sbVis
	}
	return &c, nil
}

// CheckWardenOrStaffAccess validates if the current user is the owner, a warden, or an event moderator
func CheckWardenOrStaffAccess(ctx context.Context, compID, userID, userEmail string, allowedRoles ...string) (bool, *models.Competition, error) {
	comp, err := loadPgCompetition(ctx, compID)
	if err != nil {
		return false, nil, err
	}

	roleAllowed := func(r string) bool {
		if len(allowedRoles) == 0 {
			return true
		}
		for _, ar := range allowedRoles {
			if strings.EqualFold(ar, r) {
				return true
			}
			if strings.EqualFold(ar, "moderator") && strings.EqualFold(r, "event_moderator") {
				return true
			}
		}
		return false
	}

	if roleAllowed("organizer") && userID != "" && comp.OrganizerID == userID {
		return true, comp, nil
	}

	// Approval-provisioned organizers live in competition.organizer_credentials,
	// not in the legacy competition.organizers table and not in competition_staff.
	if roleAllowed("organizer") && (userID != "" || userEmail != "") {
		var credStatus string
		err := database.CompPool.QueryRow(ctx, `
			SELECT COALESCE(status, 'active')
			FROM competition.organizer_credentials
			WHERE competition_id = $1::uuid
			  AND (
				($2 <> '' AND id::text = $2)
				OR ($3 <> '' AND lower(email) = lower($3))
			  )
			LIMIT 1
		`, comp.ID, userID, userEmail).Scan(&credStatus)
		if err == nil && credStatus == "active" {
			return true, comp, nil
		}
	}

	if userID != "" || userEmail != "" {
		var staffRole string
		err := database.CompPool.QueryRow(ctx, `
			SELECT role FROM competition.competition_staff
			WHERE competition_id = $1 AND status = 'active'
			  AND (
				($2 <> '' AND (id::text = $2 OR core_user_id::text = $2 OR lower(username::text) = lower($2)))
				OR ($3 <> '' AND lower(email::text) = lower($3))
			  )
			LIMIT 1
		`, comp.ID, userID, userEmail).Scan(&staffRole)
		if err == nil && roleAllowed(staffRole) {
			return true, comp, nil
		}
	}

	return false, comp, nil
}

// CheckWardenOrStaffAccessWithContext checks access utilizing the full fiber request locals context
func CheckWardenOrStaffAccessWithContext(c *fiber.Ctx, compID string, allowedRoles ...string) (bool, *models.Competition, error) {
	userID, _ := c.Locals("userId").(string)
	userName, _ := c.Locals("username").(string)
	userEmail, _ := c.Locals("email").(string)
	if userEmail == "" {
		userEmail, _ = c.Locals("userEmail").(string)
	}
	userRole, _ := c.Locals("role").(string)
	if userRole == "" {
		userRole, _ = c.Locals("userRole").(string)
	}
	tokenCompID, _ := c.Locals("competitionId").(string)

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	comp, err := loadPgCompetition(ctx, compID)
	if err != nil {
		return false, nil, err
	}

	// Platform Superadmins / Admins always authorized
	if strings.EqualFold(userRole, "admin") || strings.EqualFold(userRole, "superadmin") {
		return true, comp, nil
	}

	roleAllowed := func(r string) bool {
		if len(allowedRoles) == 0 {
			return true
		}
		for _, ar := range allowedRoles {
			if strings.EqualFold(ar, r) {
				return true
			}
			if strings.EqualFold(ar, "moderator") && strings.EqualFold(r, "event_moderator") {
				return true
			}
		}
		return false
	}

	tokenMatchesComp := tokenCompID == "" || tokenCompID == "*" ||
		strings.EqualFold(tokenCompID, comp.ID) ||
		(comp.Slug != "" && strings.EqualFold(tokenCompID, comp.Slug))
	if !tokenMatchesComp {
		return false, comp, nil
	}

	if comp.OrganizerID != "" && userID != "" && userID == comp.OrganizerID {
		return true, comp, nil
	}

	// Active organizer credential in the database
	var credRole string
	err = database.CompPool.QueryRow(ctx, `
		SELECT COALESCE(NULLIF(role, ''), 'organizer')
		FROM competition.organizer_credentials
		WHERE competition_id = $1::uuid
		  AND COALESCE(status, 'active') = 'active'
		  AND (
			($2 <> '' AND id::text = $2)
			OR ($3 <> '' AND lower(email) = lower($3))
			OR ($4 <> '' AND lower(username) = lower($4))
		  )
		LIMIT 1
	`, comp.ID, userID, userEmail, userName).Scan(&credRole)
	if err == nil && roleAllowed(credRole) {
		return true, comp, nil
	}

	// DB lookup in competition_staff
	var staffRole string
	err = database.CompPool.QueryRow(ctx, `
		SELECT role FROM competition.competition_staff
		WHERE competition_id = $1 AND status = 'active'
		  AND (
			($2 <> '' AND (id::text = $2 OR core_user_id::text = $2))
			OR ($3 <> '' AND lower(username::text) = lower($3))
			OR ($4 <> '' AND lower(email::text) = lower($4))
		  )
		LIMIT 1
	`, comp.ID, userID, userName, userEmail).Scan(&staffRole)
	if err == nil && roleAllowed(staffRole) {
		return true, comp, nil
	}

	return false, comp, nil
}

// GetCompetitionStaff lists all assigned wardens and moderators for a competition
// @Summary      List Competition Staff
// @Tags         warden staff
// @Security     BearerAuth
// @Produce      json
// @Param        id path string true "Competition ID"
// @Success      200 {object} map[string]interface{} "Success response"
// @Router       /warden/competitions/{id}/staff [get]
func GetCompetitionStaff(c *fiber.Ctx) error {
	id := c.Params("id")

	hasAccess, comp, err := CheckWardenOrStaffAccessWithContext(c, id, "organizer", "warden", "moderator")
	if err != nil {
		return c.Status(fiber.StatusNotFound).JSON(fiber.Map{"message": "Competition not found"})
	}
	if !hasAccess {
		return c.Status(fiber.StatusForbidden).JSON(fiber.Map{"message": "Access denied: Staff privileges required"})
	}

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	rows, err := database.CompPool.Query(ctx, `
		SELECT id::text, competition_id::text, COALESCE(core_user_id::text, ''),
		       COALESCE(username::text, ''), COALESCE(email::text, ''),
		       role, status, COALESCE(assigned_by::text, ''), assigned_at, updated_at
		FROM competition.competition_staff
		WHERE competition_id = $1
		ORDER BY assigned_at DESC
	`, comp.ID)
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Failed to fetch staff members"})
	}
	defer rows.Close()

	staffList := make([]models.CompetitionStaff, 0)
	for rows.Next() {
		var s models.CompetitionStaff
		if err := rows.Scan(&s.ID, &s.CompetitionID, &s.CoreUserID, &s.Username, &s.Email, &s.Role, &s.Status, &s.AssignedBy, &s.AssignedAt, &s.UpdatedAt); err == nil {
			staffList = append(staffList, s)
		}
	}

	return c.JSON(staffList)
}

// AddCompetitionStaff adds or updates a warden or moderator for the competition
// @Summary      Add Competition Staff
// @Tags         warden staff
// @Security     BearerAuth
// @Accept       json
// @Produce      json
// @Param        id path string true "Competition ID"
// @Param        request body map[string]interface{} true "Request payload"
// @Success      200 {object} map[string]interface{} "Success response"
// @Router       /warden/competitions/{id}/staff [post]
func AddCompetitionStaff(c *fiber.Ctx) error {
	id := c.Params("id")

	hasAccess, comp, err := CheckWardenOrStaffAccessWithContext(c, id, "organizer")
	if err != nil {
		return c.Status(fiber.StatusNotFound).JSON(fiber.Map{"message": "Competition not found"})
	}
	if !hasAccess {
		return c.Status(fiber.StatusForbidden).JSON(fiber.Map{"message": "Access denied: Only organizers can assign staff"})
	}

	var req struct {
		Email    string `json:"email"`
		Username string `json:"username"`
		Password string `json:"password"`
		Role     string `json:"role"`
	}
	if err := c.BodyParser(&req); err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "Invalid payload"})
	}

	targetEmail := strings.ToLower(strings.TrimSpace(req.Email))
	targetUsername := strings.TrimSpace(req.Username)
	if targetEmail == "" && targetUsername == "" {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "Email or username is required"})
	}
	if targetUsername == "" {
		targetUsername = strings.Split(targetEmail, "@")[0]
	}
	if targetEmail == "" {
		targetEmail = targetUsername + "@staff.exoquest.local"
	}

	role := strings.ToLower(strings.TrimSpace(req.Role))
	if role != "warden" && role != "moderator" && role != "event_moderator" && role != "organizer" {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "Invalid role. Must be warden or moderator"})
	}
	if role == "event_moderator" {
		role = "moderator"
	}

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	var passHash *string
	var passEnc *string
	if strings.TrimSpace(req.Password) != "" {
		h, hErr := bcrypt.GenerateFromPassword([]byte(strings.TrimSpace(req.Password)), bcrypt.DefaultCost)
		if hErr == nil {
			hs := string(h)
			passHash = &hs
		}
		if enc := encryptStaffSecret(strings.TrimSpace(req.Password)); enc != "" {
			passEnc = &enc
		}
	}

	now := time.Now().UTC()
	staffID := uuid.NewString()

	// Check if username already exists for this competition
	var existingID string
	_ = database.CompPool.QueryRow(ctx, `
		SELECT id::text FROM competition.competition_staff
		WHERE competition_id = $1 AND (lower(username::text) = lower($2) OR lower(email::text) = lower($3))
		LIMIT 1
	`, comp.ID, targetUsername, targetEmail).Scan(&existingID)

	if existingID != "" {
		_, err = database.CompPool.Exec(ctx, `
			UPDATE competition.competition_staff SET
				username = $2,
				email = $3,
				role = $4,
				status = 'active',
				password_hash = COALESCE($5, password_hash),
				password_enc = COALESCE($6, password_enc),
				updated_at = $7
			WHERE id = $1
		`, existingID, targetUsername, targetEmail, role, passHash, passEnc, now)
		staffID = existingID
	} else {
		_, err = database.CompPool.Exec(ctx, `
			INSERT INTO competition.competition_staff (
				id, competition_id, organizer_id, username, email, role, status,
				password_hash, password_enc, assigned_at, created_at, updated_at
			) VALUES (
				$1, $2, NULLIF($3, '')::uuid, $4, $5, $6, 'active',
				$7, $8, $9, $9, $9
			)
		`, staffID, comp.ID, comp.OrganizerID, targetUsername, targetEmail, role, passHash, passEnc, now)
	}
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Failed to assign staff member: " + err.Error()})
	}

	newStaff := models.CompetitionStaff{
		ID:            staffID,
		CompetitionID: comp.ID,
		Username:      targetUsername,
		Email:         targetEmail,
		Role:          role,
		Status:        "active",
		AssignedAt:    now,
		UpdatedAt:     now,
	}

	return c.Status(fiber.StatusCreated).JSON(newStaff)
}

// RemoveCompetitionStaff removes a staff member from the tournament
// @Summary      Remove Competition Staff
// @Tags         warden staff
// @Security     BearerAuth
// @Produce      json
// @Param        id path string true "Competition ID"
// @Param        staffId path string true "Staff ID"
// @Success      200 {object} map[string]interface{} "Success response"
// @Router       /warden/competitions/{id}/staff/{staffId} [delete]
func RemoveCompetitionStaff(c *fiber.Ctx) error {
	id := c.Params("id")
	staffID := c.Params("staffId")

	hasAccess, comp, err := CheckWardenOrStaffAccessWithContext(c, id, "organizer")
	if err != nil {
		return c.Status(fiber.StatusNotFound).JSON(fiber.Map{"message": "Competition not found"})
	}
	if !hasAccess {
		return c.Status(fiber.StatusForbidden).JSON(fiber.Map{"message": "Access denied: Only organizers can remove staff"})
	}

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	tag, err := database.CompPool.Exec(ctx, `
		DELETE FROM competition.competition_staff
		WHERE id::text = $1 AND competition_id = $2
	`, staffID, comp.ID)
	if err != nil || tag.RowsAffected() == 0 {
		return c.Status(fiber.StatusNotFound).JSON(fiber.Map{"message": "Staff member not found"})
	}

	return c.JSON(fiber.Map{"message": "Staff member removed successfully"})
}
