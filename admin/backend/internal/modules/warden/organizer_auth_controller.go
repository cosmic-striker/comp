package warden

import (
	"context"
	"strings"
	"time"

	"github.com/ExoQuest/exoquest-competition-config-backend-go/internal/database"
	"github.com/ExoQuest/exoquest-competition-config-backend-go/internal/middleware"
	"github.com/ExoQuest/exoquest-competition-config-backend-go/internal/models"
	"github.com/gofiber/fiber/v2"
	"golang.org/x/crypto/bcrypt"
)

// passwordMatchesHash compares a plaintext password against a bcrypt hash,
// accepting a historical lowercase fallback used by older auto-generated accounts.
func passwordMatchesHash(hash, password string) bool {
	if hash == "" {
		return false
	}
	if bcrypt.CompareHashAndPassword([]byte(hash), []byte(password)) == nil {
		return true
	}
	return bcrypt.CompareHashAndPassword([]byte(hash), []byte(strings.ToLower(password))) == nil
}

// OrganizerLogin authenticates an organizer (competition.organizer_credentials,
// provisioned on approval) or a warden/moderator (competition.competition_staff)
// using username/email & password against PostgreSQL.
// POST /api/competitions/organizer/login
// @Summary      Organizer Login
// @Tags         competitions auth
// @Accept       json
// @Produce      json
// @Param        request body map[string]interface{} true "Request payload"
// @Success      200 {object} map[string]interface{} "Success response"
// @Router       /competitions/organizer/login [post]
func OrganizerLogin(c *fiber.Ctx) error {
	var body struct {
		Username      string `json:"username"`
		Login         string `json:"login"`
		Identifier    string `json:"identifier"`
		Password      string `json:"password"`
		CompetitionID string `json:"competitionId"`
	}
	if err := c.BodyParser(&body); err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "Invalid request payload"})
	}

	loginVal := strings.TrimSpace(body.Username)
	if loginVal == "" {
		loginVal = strings.TrimSpace(body.Login)
	}
	if loginVal == "" {
		loginVal = strings.TrimSpace(body.Identifier)
	}
	password := strings.TrimSpace(body.Password)
	if loginVal == "" || password == "" {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "Username and password are required"})
	}

	if database.CompPool == nil {
		return c.Status(fiber.StatusServiceUnavailable).JSON(fiber.Map{"message": "Database unavailable"})
	}

	ctx, cancel := context.WithTimeout(context.Background(), 8*time.Second)
	defer cancel()

	var comp *models.Competition
	compFilterID := ""
	if strings.TrimSpace(body.CompetitionID) != "" {
		if found, err := loadPgCompetition(ctx, body.CompetitionID); err == nil && found != nil {
			comp = found
			compFilterID = found.ID
		}
	}

	var authID, authUsername, authEmail, authRole, authCompID string
	mustChangePassword := false
	authenticated := false

	// 1. Warden / moderator accounts in competition.competition_staff.
	var staffID, staffUser, staffEmail, staffHash, staffRole, staffStatus, staffCompID string
	err := database.CompPool.QueryRow(ctx, `
		SELECT id::text, COALESCE(username::text, ''), COALESCE(email::text, ''),
		       COALESCE(password_hash, ''), role, status, competition_id::text
		FROM competition.competition_staff
		WHERE (lower(username::text) = lower($1) OR lower(email::text) = lower($1))
		  AND password_hash IS NOT NULL AND password_hash <> ''
		  AND ($2 = '' OR competition_id::text = $2)
		ORDER BY assigned_at DESC
		LIMIT 1
	`, loginVal, compFilterID).Scan(&staffID, &staffUser, &staffEmail, &staffHash, &staffRole, &staffStatus, &staffCompID)
	if err == nil {
		if staffStatus == "suspended" || staffStatus == "removed" {
			return c.Status(fiber.StatusForbidden).JSON(fiber.Map{"message": "Your staff account has been suspended"})
		}
		if passwordMatchesHash(staffHash, password) {
			authenticated = true
			authID = staffID
			authUsername = staffUser
			authEmail = staffEmail
			authRole = staffRole
			authCompID = staffCompID
			_, _ = database.CompPool.Exec(ctx, `UPDATE competition.competition_staff SET last_login_at = NOW() WHERE id = $1::uuid`, staffID)
			if comp == nil && staffCompID != "" {
				comp, _ = loadPgCompetition(ctx, staffCompID)
			}
		}
	}

	// 2. Organizer accounts provisioned on approval in competition.organizer_credentials.
	if !authenticated {
		var credID, credCompID, credUser, credEmail, credHash, credRole, credStatus string
		var credMustChange bool
		credErr := database.CompPool.QueryRow(ctx, `
			SELECT id::text, competition_id::text, COALESCE(username, ''), COALESCE(email, ''),
			       COALESCE(password_hash, ''), COALESCE(role, 'organizer'), COALESCE(status, 'active'),
			       COALESCE(must_change_password, false)
			FROM competition.organizer_credentials
			WHERE (lower(username) = lower($1) OR lower(email) = lower($1))
			  AND password_hash IS NOT NULL AND password_hash <> ''
			  AND ($2 = '' OR competition_id::text = $2)
			ORDER BY created_at DESC
			LIMIT 1
		`, loginVal, compFilterID).Scan(&credID, &credCompID, &credUser, &credEmail, &credHash, &credRole, &credStatus, &credMustChange)
		if credErr == nil {
			if credStatus == "suspended" || credStatus == "removed" || credStatus == "rejected" {
				return c.Status(fiber.StatusForbidden).JSON(fiber.Map{"message": "Your organizer account has been suspended"})
			}
			if passwordMatchesHash(credHash, password) {
				authenticated = true
				authID = credID
				authUsername = credUser
				authEmail = credEmail
				authRole = credRole
				if authRole == "" {
					authRole = "organizer"
				}
				authCompID = credCompID
				mustChangePassword = credMustChange
				_, _ = database.CompPool.Exec(ctx, `UPDATE competition.organizer_credentials SET last_login_at = NOW() WHERE id = $1::uuid`, credID)
				if comp == nil {
					comp, _ = loadPgCompetition(ctx, credCompID)
				}
			}
		}
	}

	if !authenticated {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"message": "Invalid username or password"})
	}
	if comp == nil || !strings.EqualFold(strings.TrimSpace(comp.ApprovalStatus), "approved") || strings.EqualFold(strings.TrimSpace(comp.Status), "trashed") {
		return c.Status(fiber.StatusForbidden).JSON(fiber.Map{"message": "Competition is pending approval or access has been revoked"})
	}

	token, err := middleware.GenerateOrganizerAccessToken(authID, authUsername, authRole, authEmail, authCompID, mustChangePassword)
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Failed to generate authorization token"})
	}

	middleware.SetAuthCookies(c, token)

	return c.JSON(fiber.Map{
		"success": true,
		"token":   token,
		"organizer": fiber.Map{
			"id":                 authID,
			"username":           authUsername,
			"email":              authEmail,
			"role":               authRole,
			"competitionId":      authCompID,
			"mustChangePassword": mustChangePassword,
		},
		"competition": comp,
	})
}

func validOneTimeTokenExpiry(expiresAt *time.Time, now time.Time) bool {
	if expiresAt == nil {
		return false
	}
	return expiresAt.After(now)
}

// VerifyOrganizerToken authenticates an organizer or staff member via the
// one-time token sent in their approval / invitation email.
// POST /api/competitions/organizer/verify-token
// @Summary      Verify Organizer Token
// @Tags         competitions auth
// @Accept       json
// @Produce      json
// @Param        request body map[string]interface{} true "Request payload"
// @Success      200 {object} map[string]interface{} "Success response"
// @Router       /competitions/organizer/verify-token [post]
func VerifyOrganizerToken(c *fiber.Ctx) error {
	var body struct {
		Token string `json:"token"`
	}
	_ = c.BodyParser(&body)

	token := strings.TrimSpace(body.Token)
	if token == "" {
		token = strings.TrimSpace(c.Query("token"))
	}
	if token == "" {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "One-time login token is required"})
	}
	if database.CompPool == nil {
		return c.Status(fiber.StatusServiceUnavailable).JSON(fiber.Map{"message": "Database unavailable"})
	}

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	// 1. Organizer credentials provisioned by competition approval.
	var credID, credCompID, credUsername, credEmail, credRole, credStatus string
	var credExpiresAt *time.Time
	var credMustChange bool
	credErr := database.CompPool.QueryRow(ctx, `
		UPDATE competition.organizer_credentials
		SET one_time_login_token = NULL, last_login_at = NOW()
		WHERE one_time_login_token = $1
		  AND token_expires_at IS NOT NULL AND token_expires_at > NOW()
		RETURNING id::text, competition_id::text, COALESCE(username, ''), COALESCE(email, ''),
		       COALESCE(role, 'organizer'), COALESCE(status, 'active'), token_expires_at,
		       COALESCE(must_change_password, false)
	`, token).Scan(&credID, &credCompID, &credUsername, &credEmail, &credRole, &credStatus, &credExpiresAt, &credMustChange)
	if credErr == nil {
		if !validOneTimeTokenExpiry(credExpiresAt, time.Now().UTC()) {
			return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"message": "Invalid or expired one-time login token"})
		}
		if credStatus == "suspended" || credStatus == "removed" || credStatus == "rejected" {
			return c.Status(fiber.StatusForbidden).JSON(fiber.Map{"message": "Organizer account is suspended"})
		}
		comp, _ := loadPgCompetition(ctx, credCompID)
		if comp == nil || !strings.EqualFold(strings.TrimSpace(comp.ApprovalStatus), "approved") || strings.EqualFold(strings.TrimSpace(comp.Status), "trashed") {
			return c.Status(fiber.StatusForbidden).JSON(fiber.Map{"message": "Competition is pending approval or access has been revoked"})
		}
		authToken, err := middleware.GenerateOrganizerAccessToken(credID, credUsername, credRole, credEmail, credCompID, credMustChange)
		if err != nil {
			return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Failed to create session token"})
		}
		middleware.SetAuthCookies(c, authToken)
		return c.JSON(fiber.Map{
			"success": true,
			"token":   authToken,
			"organizer": fiber.Map{
				"id":                 credID,
				"username":           credUsername,
				"email":              credEmail,
				"role":               credRole,
				"competitionId":      credCompID,
				"mustChangePassword": credMustChange,
			},
			"competition": comp,
		})
	}

	// 2. Warden / moderator invitation token in competition.competition_staff.
	var staffID, compID, username, email, role, status string
	var expiresAt *time.Time
	err := database.CompPool.QueryRow(ctx, `
		UPDATE competition.competition_staff
		SET one_time_login_token = NULL, last_login_at = NOW()
		WHERE one_time_login_token = $1
		  AND token_expires_at IS NOT NULL AND token_expires_at > NOW()
		RETURNING id::text, competition_id::text, COALESCE(username::text, ''), COALESCE(email::text, ''),
		       role, status, token_expires_at
	`, token).Scan(&staffID, &compID, &username, &email, &role, &status, &expiresAt)
	if err != nil {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"message": "Invalid or expired one-time login token"})
	}

	if !validOneTimeTokenExpiry(expiresAt, time.Now().UTC()) {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"message": "Invalid or expired one-time login token"})
	}
	if status == "suspended" || status == "removed" || status == "rejected" {
		return c.Status(fiber.StatusForbidden).JSON(fiber.Map{"message": "Organizer account is suspended"})
	}

	comp, _ := loadPgCompetition(ctx, compID)
	if comp == nil || !strings.EqualFold(strings.TrimSpace(comp.ApprovalStatus), "approved") || strings.EqualFold(strings.TrimSpace(comp.Status), "trashed") {
		return c.Status(fiber.StatusForbidden).JSON(fiber.Map{"message": "Competition is pending approval or access has been revoked"})
	}
	authToken, err := middleware.GenerateOrganizerAccessToken(staffID, username, role, email, compID, false)
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Failed to create session token"})
	}

	middleware.SetAuthCookies(c, authToken)

	return c.JSON(fiber.Map{
		"success": true,
		"token":   authToken,
		"organizer": fiber.Map{
			"id":                 staffID,
			"username":           username,
			"email":              email,
			"role":               role,
			"competitionId":      compID,
			"mustChangePassword": false,
		},
		"competition": comp,
	})
}

// GetOrganizerMe returns current session details for the authenticated organizer
// or staff member.
// GET /api/competitions/organizer/me
// @Summary      Get Current Organizer
// @Tags         competitions auth
// @Security     BearerAuth
// @Produce      json
// @Success      200 {object} map[string]interface{} "Success response"
// @Router       /competitions/organizer/me [get]
func GetOrganizerMe(c *fiber.Ctx) error {
	claimUserID, _ := c.Locals("userId").(string)
	claimUsername, _ := c.Locals("username").(string)
	if claimUserID == "" && claimUsername == "" {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"message": "Unauthorized"})
	}

	if database.CompPool == nil {
		return c.Status(fiber.StatusServiceUnavailable).JSON(fiber.Map{"message": "Database unavailable"})
	}

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	var id, username, email, role, compID string
	var createdAt time.Time
	var lastLoginAt *time.Time
	mustChangePassword := false

	// 1. competition.organizer_credentials (approval-provisioned organizers).
	err := database.CompPool.QueryRow(ctx, `
		SELECT id::text, COALESCE(username, ''), COALESCE(email, ''), COALESCE(role, 'organizer'),
		       competition_id::text, created_at, last_login_at, COALESCE(must_change_password, false)
		FROM competition.organizer_credentials
		WHERE (id::text = $1 OR (NULLIF($2, '') IS NOT NULL AND lower(username) = lower($2)))
		  AND COALESCE(status, 'active') = 'active'
		LIMIT 1
	`, claimUserID, claimUsername).Scan(&id, &username, &email, &role, &compID, &createdAt, &lastLoginAt, &mustChangePassword)
	if err != nil {
		// 2. competition.competition_staff (wardens / moderators).
		err = database.CompPool.QueryRow(ctx, `
			SELECT id::text, COALESCE(username::text, ''), COALESCE(email::text, ''), role,
			       competition_id::text, assigned_at, last_login_at
			FROM competition.competition_staff
			WHERE (id::text = $1 OR (NULLIF($2, '') IS NOT NULL AND lower(username::text) = lower($2)))
			  AND COALESCE(status, 'active') = 'active'
			LIMIT 1
		`, claimUserID, claimUsername).Scan(&id, &username, &email, &role, &compID, &createdAt, &lastLoginAt)
		if err != nil {
			return c.Status(fiber.StatusForbidden).JSON(fiber.Map{"message": "Organizer profile is inactive or not found"})
		}
	}

	var comp *models.Competition
	if compID != "" {
		comp, _ = loadPgCompetition(ctx, compID)
	}
	tokenComp, _ := c.Locals("competitionId").(string)
	if tokenComp != "" && tokenComp != "*" &&
		!strings.EqualFold(tokenComp, compID) &&
		(comp == nil || !strings.EqualFold(tokenComp, comp.Slug)) {
		return c.Status(fiber.StatusForbidden).JSON(fiber.Map{"message": "Token is not scoped to this competition"})
	}

	if comp == nil || !strings.EqualFold(strings.TrimSpace(comp.ApprovalStatus), "approved") || strings.EqualFold(strings.TrimSpace(comp.Status), "trashed") {
		return c.Status(fiber.StatusForbidden).JSON(fiber.Map{"message": "Competition is pending approval or access has been revoked"})
	}

	return c.JSON(fiber.Map{
		"organizer": fiber.Map{
			"id":                 id,
			"username":           username,
			"email":              email,
			"role":               role,
			"competitionId":      compID,
			"mustChangePassword": mustChangePassword,
			"createdAt":          createdAt,
			"lastLoginAt":        lastLoginAt,
		},
		"competition": comp,
	})
}

// ChangeOrganizerCredentials allows an organizer to update their auto-generated username & password.
// POST /api/competitions/organizer/change-credentials
// @Summary      Change Organizer Credentials
// @Tags         competitions auth
// @Security     BearerAuth
// @Accept       json
// @Produce      json
// @Param        request body map[string]interface{} true "Request payload"
// @Success      200 {object} map[string]interface{} "Success response"
// @Router       /competitions/organizer/change-credentials [post]
func ChangeOrganizerCredentials(c *fiber.Ctx) error {
	userID, _ := c.Locals("userId").(string)
	if userID == "" {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"message": "Authentication required"})
	}

	var body struct {
		NewUsername string `json:"newUsername"`
		NewPassword string `json:"newPassword"`
	}
	if err := c.BodyParser(&body); err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "Invalid request payload"})
	}

	newUsername := strings.TrimSpace(body.NewUsername)
	newPassword := strings.TrimSpace(body.NewPassword)
	if newUsername == "" || newPassword == "" {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "New username and password are required"})
	}
	if len(newPassword) < 8 {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "Password must be at least 8 characters long"})
	}

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	var org models.CompetitionOrganizer
	err := database.CompPool.QueryRow(ctx, `
		SELECT id::text, competition_id::text, COALESCE(email, ''), COALESCE(role, 'organizer')
		FROM competition.organizer_credentials
		WHERE (id::text = $1 OR LOWER(username) = LOWER($1))
		  AND COALESCE(status, 'active') = 'active'
		LIMIT 1;
	`, userID).Scan(&org.ID, &org.CompetitionID, &org.Email, &org.Role)
	if err != nil {
		return c.Status(fiber.StatusForbidden).JSON(fiber.Map{"message": "Organizer account is inactive or not found"})
	}
	tokenComp, _ := c.Locals("competitionId").(string)
	if tokenComp != "" && tokenComp != "*" && !strings.EqualFold(tokenComp, org.CompetitionID) {
		comp, _ := loadPgCompetition(ctx, org.CompetitionID)
		if comp == nil || !strings.EqualFold(tokenComp, comp.Slug) {
			return c.Status(fiber.StatusForbidden).JSON(fiber.Map{"message": "Token is not scoped to this competition"})
		}
	}

	var count int
	_ = database.CompPool.QueryRow(ctx, `
		SELECT COUNT(*) FROM competition.organizer_credentials
		WHERE competition_id::text = $1 AND LOWER(username) = LOWER($2) AND id::text != $3;
	`, org.CompetitionID, newUsername, org.ID).Scan(&count)
	if count > 0 {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "Username is already taken in this competition"})
	}

	hashedPassword, err := bcrypt.GenerateFromPassword([]byte(newPassword), bcrypt.DefaultCost)
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Failed to hash new password"})
	}

	now := time.Now().UTC()
	_, err = database.CompPool.Exec(ctx, `
		UPDATE competition.organizer_credentials
		SET username = $1, password_hash = $2, must_change_password = false,
		    password_changed_at = $3, updated_at = $3
		WHERE id::text = $4;
	`, newUsername, string(hashedPassword), now, org.ID)
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Failed to update credentials"})
	}

	token, err := middleware.GenerateOrganizerAccessToken(org.ID, newUsername, org.Role, org.Email, org.CompetitionID, false)
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Failed to issue new session token"})
	}

	middleware.SetAuthCookies(c, token)

	return c.JSON(fiber.Map{
		"success": true,
		"message": "Credentials updated successfully",
		"token":   token,
		"organizer": fiber.Map{
			"id":                 org.ID,
			"username":           newUsername,
			"email":              org.Email,
			"role":               org.Role,
			"competitionId":      org.CompetitionID,
			"mustChangePassword": false,
		},
	})
}

// ListCompetitionWardens returns all staff (organizers & wardens) for a tournament
// @Summary      List Competition Wardens
// @Tags         competitions staff
// @Security     BearerAuth
// @Produce      json
// @Param        id path string true "Competition ID"
// @Success      200 {object} map[string]interface{} "Success response"
// @Router       /competitions/{id}/wardens [get]
func ListCompetitionWardens(c *fiber.Ctx) error {
	return GetCompetitionStaff(c)
}

// CreateCompetitionWarden allows the organizer to provision co-wardens for their tournament
// @Summary      Create Competition Warden
// @Tags         competitions staff
// @Security     BearerAuth
// @Accept       json
// @Produce      json
// @Param        id path string true "Competition ID"
// @Param        request body map[string]interface{} true "Request payload"
// @Success      200 {object} map[string]interface{} "Success response"
// @Router       /competitions/{id}/wardens [post]
func CreateCompetitionWarden(c *fiber.Ctx) error {
	return AddCompetitionStaff(c)
}

// DeleteCompetitionWarden revokes a warden/moderator account
// @Summary      Delete Competition Warden
// @Tags         competitions staff
// @Security     BearerAuth
// @Produce      json
// @Param        id path string true "Competition ID"
// @Param        wardenId path string true "Warden ID"
// @Success      200 {object} map[string]interface{} "Success response"
// @Router       /competitions/{id}/wardens/{wardenId} [delete]
func DeleteCompetitionWarden(c *fiber.Ctx) error {
	compId := c.Params("id")
	wardenId := c.Params("wardenId")
	if compId == "" || wardenId == "" {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "Competition ID and Staff ID are required"})
	}

	hasAccess, comp, err := CheckWardenOrStaffAccessWithContext(c, compId, "organizer")
	if err != nil || !hasAccess || comp == nil {
		return c.Status(fiber.StatusForbidden).JSON(fiber.Map{"message": "Access denied: Only competition organizers may revoke staff"})
	}

	if database.CompPool == nil {
		return c.Status(fiber.StatusServiceUnavailable).JSON(fiber.Map{"message": "Database unavailable"})
	}

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	tag, err := database.CompPool.Exec(ctx, `
		DELETE FROM competition.competition_staff
		WHERE competition_id = $1::uuid
		  AND (id::text = $2 OR lower(username::text) = lower($2) OR lower(email::text) = lower($2))
	`, comp.ID, wardenId)
	if err != nil || tag.RowsAffected() == 0 {
		return c.Status(fiber.StatusNotFound).JSON(fiber.Map{"message": "Staff member not found"})
	}

	return c.JSON(fiber.Map{
		"success": true,
		"message": "Staff access revoked successfully",
	})
}

// OrganizerLogout invalidates all competition admin-console auth cookies.
// @Summary      Organizer Logout
// @Tags         competitions auth
// @Produce      json
// @Success      200 {object} map[string]interface{} "Success response"
// @Router       /competitions/organizer/logout [post]
func OrganizerLogout(c *fiber.Ctx) error {
	middleware.ClearAuthCookies(c)

	return c.JSON(fiber.Map{
		"success": true,
		"message": "Staff session logged out successfully",
	})
}
