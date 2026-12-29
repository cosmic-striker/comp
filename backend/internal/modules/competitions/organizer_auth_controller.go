package competitions

import (
	"context"
	"errors"
	"strings"
	"time"

	"github.com/ExoQuest/exoquest-competition-backend-go/internal/crypto"
	"github.com/ExoQuest/exoquest-competition-backend-go/internal/database"
	"github.com/ExoQuest/exoquest-competition-backend-go/internal/middleware"
	"github.com/ExoQuest/exoquest-competition-backend-go/internal/models"
	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"
	"golang.org/x/crypto/bcrypt"
)

func findPgCompetition(ctx context.Context, idOrSlug string) (*models.Competition, error) {
	if database.CompPool == nil || strings.TrimSpace(idOrSlug) == "" {
		return nil, errors.New("competition not found")
	}
	var c models.Competition
	err := database.CompPool.QueryRow(ctx, `
		SELECT id::text, COALESCE(organizer_id::text, ''), title, slug,
		       COALESCE(description, ''), COALESCE(primary_domain, ''),
		       starts_at, ends_at, status, COALESCE(plan, ''),
		       participation_mode, COALESCE(team_max_size, 4), COALESCE(approval_status, 'approved')
		FROM competition.competitions
		WHERE id::text = $1 OR lower(slug) = lower($1)
		LIMIT 1
	`, strings.TrimSpace(idOrSlug)).Scan(
		&c.ID, &c.OrganizerID, &c.Title, &c.Slug,
		&c.Description, &c.PrimaryDomain,
		&c.StartTime, &c.EndTime, &c.Status, &c.Plan,
		&c.ParticipationType, &c.TeamMaxSize, &c.ApprovalStatus,
	)
	if err != nil {
		return nil, err
	}
	return &c, nil
}

func checkBcryptWithCaseFallback(hash, password string) bool {
	if bcrypt.CompareHashAndPassword([]byte(hash), []byte(password)) == nil {
		return true
	}
	altPasswords := []string{strings.ToLower(password), strings.Title(password), strings.ToUpper(password)}
	for _, alt := range altPasswords {
		if alt != password && bcrypt.CompareHashAndPassword([]byte(hash), []byte(alt)) == nil {
			return true
		}
	}
	return false
}

// OrganizerLogout clears all competition auth cookies.
// @Summary      Organizer Logout
// @Tags         competitions auth
// @Produce      json
// @Success      200 {object} map[string]interface{} "Success response"
// @Router       /competitions/organizer/logout [post]
func OrganizerLogout(c *fiber.Ctx) error {
	for _, name := range []string{middleware.AccessCookieName, middleware.OrganizerCookieName} {
		c.Cookie(&fiber.Cookie{
			Name:     name,
			Value:    "",
			Expires:  time.Now().Add(-24 * time.Hour),
			MaxAge:   -1,
			HTTPOnly: false,
			SameSite: "Lax",
			Path:     "/",
		})
	}
	return c.JSON(fiber.Map{"success": true, "message": "Organizer logged out"})
}

func setOrganizerCookies(c *fiber.Ctx, token string) {
	for _, name := range []string{middleware.AccessCookieName, middleware.OrganizerCookieName} {
		c.Cookie(&fiber.Cookie{
			Name:     name,
			Value:    token,
			Expires:  time.Now().Add(7 * 24 * time.Hour),
			HTTPOnly: false,
			SameSite: "Lax",
			Path:     "/",
		})
	}
}

// OrganizerLogin authenticates an Organizer (via competition.organizers) or
// per-competition staff (warden/moderator via competition.competition_staff).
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
		if found, err := findPgCompetition(ctx, body.CompetitionID); err == nil {
			comp = found
			compFilterID = found.ID
		}
	}

	var authID, authUsername, authEmail, authRole, authCompID string
	authenticated := false

	// 1. Check competition_staff (wardens, moderators, per-event staff)
	var staffID, staffCompID, staffUser, staffEmail, staffHash, staffRole, staffStatus string
	err := database.CompPool.QueryRow(ctx, `
		SELECT id::text, competition_id::text, COALESCE(username::text, ''), COALESCE(email::text, ''),
		       COALESCE(password_hash, ''), role, status
		FROM competition.competition_staff
		WHERE (lower(username::text) = lower($1) OR lower(email::text) = lower($1))
		  AND password_hash IS NOT NULL AND password_hash <> ''
		  AND ($2 = '' OR competition_id::text = $2)
		ORDER BY assigned_at DESC
		LIMIT 1
	`, loginVal, compFilterID).Scan(&staffID, &staffCompID, &staffUser, &staffEmail, &staffHash, &staffRole, &staffStatus)
	if err == nil {
		if staffStatus == "suspended" || staffStatus == "removed" {
			return c.Status(fiber.StatusForbidden).JSON(fiber.Map{"message": "Your staff account has been suspended"})
		}
		if checkBcryptWithCaseFallback(staffHash, password) {
			authenticated = true
			authID = staffID
			authUsername = staffUser
			authEmail = staffEmail
			authRole = staffRole
			authCompID = staffCompID
			_, _ = database.CompPool.Exec(ctx, `UPDATE competition.competition_staff SET last_login_at = NOW() WHERE id = $1`, staffID)
			if comp == nil && staffCompID != "" {
				comp, _ = findPgCompetition(ctx, staffCompID)
			}
		}
	}

	// 2. Check competition.organizer_credentials (accounts provisioned by platform approval)
	if !authenticated {
		var credID, credCompID, credUser, credEmail, credHash, credRole, credStatus string
		credErr := database.CompPool.QueryRow(ctx, `
			SELECT id::text, competition_id::text, COALESCE(username, ''), COALESCE(email, ''),
			       COALESCE(password_hash, ''), COALESCE(role, 'organizer'), COALESCE(status, 'active')
			FROM competition.organizer_credentials
			WHERE (lower(username) = lower($1) OR lower(email) = lower($1))
			  AND password_hash IS NOT NULL AND password_hash <> ''
			  AND ($2 = '' OR competition_id::text = $2)
			ORDER BY created_at DESC
			LIMIT 1
		`, loginVal, compFilterID).Scan(&credID, &credCompID, &credUser, &credEmail, &credHash, &credRole, &credStatus)
		if credErr == nil {
			if credStatus == "suspended" || credStatus == "removed" || credStatus == "rejected" {
				return c.Status(fiber.StatusForbidden).JSON(fiber.Map{"message": "Your organizer account is suspended"})
			}
			if !checkBcryptWithCaseFallback(credHash, password) {
				return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"message": "Invalid username or password"})
			}
			authenticated = true
			authID = credID
			authUsername = credUser
			authEmail = credEmail
			authRole = credRole
			if authRole == "" {
				authRole = "organizer"
			}
			authCompID = credCompID
			_, _ = database.CompPool.Exec(ctx, `UPDATE competition.organizer_credentials SET last_login_at = NOW() WHERE id = $1::uuid`, credID)
			comp, _ = findPgCompetition(ctx, credCompID)
		}
	}

	if !authenticated {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"message": "Invalid username or password"})
	}
	if comp == nil || !strings.EqualFold(strings.TrimSpace(comp.ApprovalStatus), "approved") || strings.EqualFold(strings.TrimSpace(comp.Status), "trashed") {
		return c.Status(fiber.StatusForbidden).JSON(fiber.Map{"message": "Competition is pending approval or access has been revoked"})
	}

	token, err := middleware.GenerateOrganizerAccessToken(authID, authUsername, authRole, authEmail, authCompID)
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Failed to generate authorization token"})
	}

	setOrganizerCookies(c, token)

	var compResp any = nil
	if comp != nil {
		compResp = comp
	}

	return c.JSON(fiber.Map{
		"success": true,
		"token":   token,
		"organizer": fiber.Map{
			"id":            authID,
			"username":      authUsername,
			"email":         authEmail,
			"role":          authRole,
			"competitionId": authCompID,
		},
		"competition": compResp,
	})
}

func validOneTimeTokenExpiry(expiresAt *time.Time, now time.Time) bool {
	if expiresAt == nil {
		return false
	}
	return expiresAt.After(now)
}

// VerifyOrganizerToken authenticates an organizer/staff via a one-time login token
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

	// 1. One-time token issued at approval lives in competition.organizer_credentials.
	var credID, credCompID, credUsername, credEmail, credRole, credStatus string
	var credExpiresAt *time.Time
	credErr := database.CompPool.QueryRow(ctx, `
		UPDATE competition.organizer_credentials
		SET one_time_login_token = NULL, last_login_at = NOW()
		WHERE one_time_login_token = $1
		  AND token_expires_at IS NOT NULL AND token_expires_at > NOW()
		RETURNING id::text, competition_id::text, COALESCE(username, ''), COALESCE(email, ''),
		       COALESCE(role, 'organizer'), COALESCE(status, 'active'), token_expires_at
	`, token).Scan(&credID, &credCompID, &credUsername, &credEmail, &credRole, &credStatus, &credExpiresAt)
	if credErr == nil {
		if !validOneTimeTokenExpiry(credExpiresAt, time.Now().UTC()) {
			return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"message": "Invalid or expired one-time login token"})
		}
		if credStatus == "suspended" || credStatus == "removed" || credStatus == "rejected" {
			return c.Status(fiber.StatusForbidden).JSON(fiber.Map{"message": "Organizer account is suspended"})
		}
		comp, _ := findPgCompetition(ctx, credCompID)
		if comp == nil || !strings.EqualFold(strings.TrimSpace(comp.ApprovalStatus), "approved") || strings.EqualFold(strings.TrimSpace(comp.Status), "trashed") {
			return c.Status(fiber.StatusForbidden).JSON(fiber.Map{"message": "Competition is pending approval or access has been revoked"})
		}
		authToken, err := middleware.GenerateOrganizerAccessToken(credID, credUsername, credRole, credEmail, credCompID)
		if err != nil {
			return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Failed to create session token"})
		}
		setOrganizerCookies(c, authToken)
		return c.JSON(fiber.Map{
			"success": true,
			"token":   authToken,
			"organizer": fiber.Map{
				"id":            credID,
				"username":      credUsername,
				"email":         credEmail,
				"role":          credRole,
				"competitionId": credCompID,
			},
			"competition": comp,
		})
	}

	// 2. Per-competition staff one-time token in competition.competition_staff.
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

	comp, _ := findPgCompetition(ctx, compID)
	if comp == nil || !strings.EqualFold(strings.TrimSpace(comp.ApprovalStatus), "approved") || strings.EqualFold(strings.TrimSpace(comp.Status), "trashed") {
		return c.Status(fiber.StatusForbidden).JSON(fiber.Map{"message": "Competition is pending approval or access has been revoked"})
	}
	authToken, err := middleware.GenerateOrganizerAccessToken(staffID, username, role, email, compID)
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Failed to create session token"})
	}

	setOrganizerCookies(c, authToken)

	return c.JSON(fiber.Map{
		"success": true,
		"token":   authToken,
		"organizer": fiber.Map{
			"id":            staffID,
			"username":      username,
			"email":         email,
			"role":          role,
			"competitionId": compID,
		},
		"competition": comp,
	})
}

// GetOrganizerMe returns current session details for the authenticated organizer or staff member
// @Summary      Get Current Organizer
// @Tags         competitions auth
// @Security     BearerAuth
// @Produce      json
// @Success      200 {object} map[string]interface{} "Success response"
// @Router       /competitions/organizer/me [get]
func GetOrganizerMe(c *fiber.Ctx) error {
	claims, ok := c.Locals("user").(*middleware.JWTClaims)
	if !ok || claims == nil {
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

	// 1. Check competition.organizer_credentials (approval-provisioned organizer accounts)
	err := database.CompPool.QueryRow(ctx, `
		SELECT id::text, COALESCE(username, ''), COALESCE(email, ''), COALESCE(role, 'organizer'),
		       competition_id::text, created_at, last_login_at
		FROM competition.organizer_credentials
		WHERE (id::text = $1 OR lower(username) = lower($2))
		  AND COALESCE(status, 'active') = 'active'
		LIMIT 1
	`, claims.UserID, claims.Username).Scan(&id, &username, &email, &role, &compID, &createdAt, &lastLoginAt)
	if err != nil {
		// 2. Check competition.competition_staff (wardens / moderators)
		err = database.CompPool.QueryRow(ctx, `
			SELECT id::text, COALESCE(username::text, ''), COALESCE(email::text, ''), role, competition_id::text, created_at, last_login_at
			FROM competition.competition_staff
			WHERE (id::text = $1 OR lower(username::text) = lower($2))
			  AND COALESCE(status, 'active') = 'active'
			LIMIT 1
		`, claims.UserID, claims.Username).Scan(&id, &username, &email, &role, &compID, &createdAt, &lastLoginAt)
		if err != nil {
			return c.Status(fiber.StatusForbidden).JSON(fiber.Map{"message": "Organizer profile is inactive or not found"})
		}
	}

	comp, _ := findPgCompetition(ctx, compID)
	tokenComp := claims.CompetitionID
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
			"id":            id,
			"username":      username,
			"email":         email,
			"role":          role,
			"competitionId": compID,
			"createdAt":     createdAt,
			"lastLoginAt":   lastLoginAt,
		},
		"competition": comp,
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
	compId := c.Params("id")
	if err := authorizeStaffAccess(c, compId, false); err != nil || c.Response().StatusCode() >= 400 {
		return err
	}
	if compId == "" {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "Competition ID is required"})
	}

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	comp, err := findPgCompetition(ctx, compId)
	if err != nil {
		return c.Status(fiber.StatusNotFound).JSON(fiber.Map{"message": "Competition not found"})
	}

	rows, err := database.CompPool.Query(ctx, `
		SELECT id::text, COALESCE(username::text, ''), COALESCE(email::text, ''),
		       role, status, created_at, last_login_at, competition_id::text
		FROM competition.competition_staff
		WHERE competition_id = $1
		ORDER BY created_at DESC
	`, comp.ID)
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Failed to fetch staff members"})
	}
	defer rows.Close()

	response := make([]fiber.Map, 0)
	for rows.Next() {
		var id, username, email, role, status, cID string
		var createdAt time.Time
		var lastLoginAt *time.Time
		if err := rows.Scan(&id, &username, &email, &role, &status, &createdAt, &lastLoginAt, &cID); err == nil {
			response = append(response, fiber.Map{
				"id":            id,
				"username":      username,
				"email":         email,
				"role":          role,
				"status":        status,
				"createdAt":     createdAt,
				"lastLoginAt":   lastLoginAt,
				"competitionId": cID,
			})
		}
	}

	return c.JSON(response)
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
	compId := c.Params("id")
	if err := authorizeStaffAccess(c, compId, true); err != nil || c.Response().StatusCode() >= 400 {
		return err
	}
	if compId == "" {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "Competition ID is required"})
	}

	var body struct {
		Username string `json:"username"`
		Password string `json:"password"`
		Email    string `json:"email"`
		Role     string `json:"role"`
	}
	if err := c.BodyParser(&body); err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "Invalid request payload"})
	}

	username := strings.TrimSpace(body.Username)
	password := strings.TrimSpace(body.Password)
	if username == "" || password == "" {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "Username and password are required"})
	}

	role := strings.ToLower(strings.TrimSpace(body.Role))
	if role == "event_moderator" {
		role = "moderator"
	}
	if role != "organizer" && role != "warden" && role != "moderator" {
		role = "warden"
	}

	hashedPassword, err := bcrypt.GenerateFromPassword([]byte(password), bcrypt.DefaultCost)
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Failed to hash password"})
	}

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	comp, err := findPgCompetition(ctx, compId)
	if err != nil {
		return c.Status(fiber.StatusNotFound).JSON(fiber.Map{"message": "Competition not found"})
	}

	var exists int
	_ = database.CompPool.QueryRow(ctx, `
		SELECT 1 FROM competition.competition_staff
		WHERE competition_id = $1 AND lower(username::text) = lower($2)
	`, comp.ID, username).Scan(&exists)
	if exists == 1 {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "A staff member with this username already exists for this competition"})
	}

	now := time.Now().UTC()
	wardenID := uuid.NewString()
	var encPtr *string
	if enc, encErr := crypto.EncryptStaffPassword(password); encErr == nil {
		encPtr = &enc
	}

	_, err = database.CompPool.Exec(ctx, `
		INSERT INTO competition.competition_staff (
			id, competition_id, organizer_id, username, email, password_hash, password_enc, role, status, created_at
		) VALUES ($1, $2, NULLIF($3, '')::uuid, $4, $5, $6, $7, $8, 'active', $9)
	`, wardenID, comp.ID, comp.OrganizerID, username, strings.TrimSpace(body.Email), string(hashedPassword), encPtr, role, now)
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Failed to provision warden account"})
	}

	return c.JSON(fiber.Map{
		"success": true,
		"message": "Staff account provisioned successfully",
		"warden": fiber.Map{
			"id":            wardenID,
			"username":      username,
			"email":         body.Email,
			"role":          role,
			"competitionId": comp.ID,
			"createdAt":     now,
		},
	})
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
	if err := authorizeStaffAccess(c, compId, true); err != nil || c.Response().StatusCode() >= 400 {
		return err
	}
	wardenId := c.Params("wardenId")
	if compId == "" || wardenId == "" {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "Competition ID and Staff ID are required"})
	}

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	comp, err := findPgCompetition(ctx, compId)
	if err != nil {
		return c.Status(fiber.StatusNotFound).JSON(fiber.Map{"message": "Competition not found"})
	}

	tag, err := database.CompPool.Exec(ctx, `
		DELETE FROM competition.competition_staff
		WHERE competition_id = $1 AND (id::text = $2 OR lower(username::text) = lower($2) OR lower(email::text) = lower($2))
	`, comp.ID, wardenId)
	if err != nil || tag.RowsAffected() == 0 {
		return c.Status(fiber.StatusNotFound).JSON(fiber.Map{"message": "Staff member not found"})
	}

	return c.JSON(fiber.Map{
		"success": true,
		"message": "Staff access revoked successfully",
	})
}

// authorizeStaffAccess enforces that the caller may manage staff for compId.
func authorizeStaffAccess(c *fiber.Ctx, compId string, manage bool) error {
	role, _ := c.Locals("userRole").(string)
	if role == "" {
		role, _ = c.Locals("role").(string)
	}
	if role == "admin" || role == "superadmin" {
		return nil
	}
	userID, _ := c.Locals("userId").(string)
	username, _ := c.Locals("username").(string)
	tokenComp, _ := c.Locals("competitionId").(string)
	var email string
	if claims, ok := c.Locals("user").(*middleware.JWTClaims); ok && claims != nil {
		email = claims.Email
	}

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	comp, err := findPgCompetition(ctx, compId)
	if err != nil {
		return c.Status(fiber.StatusNotFound).JSON(fiber.Map{"message": "Competition not found"})
	}

	sameComp := tokenComp == "" || tokenComp == "*" ||
		strings.EqualFold(tokenComp, comp.ID) ||
		(comp.Slug != "" && strings.EqualFold(tokenComp, comp.Slug))
	if !sameComp {
		return c.Status(fiber.StatusForbidden).JSON(fiber.Map{"message": "Access denied: you do not manage this competition"})
	}

	if comp.OrganizerID != "" && userID != "" && userID == comp.OrganizerID {
		return nil
	}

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
	`, comp.ID, userID, email, username).Scan(&credRole)
	if err == nil && strings.EqualFold(credRole, "organizer") {
		return nil
	}

	var staffRole string
	err = database.CompPool.QueryRow(ctx, `
		SELECT role FROM competition.competition_staff
		WHERE competition_id = $1::uuid AND status = 'active'
		  AND (
			($2 <> '' AND (id::text = $2 OR core_user_id::text = $2))
			OR ($3 <> '' AND lower(username) = lower($3))
			OR ($4 <> '' AND lower(email) = lower($4))
		  )
		LIMIT 1
	`, comp.ID, userID, username, email).Scan(&staffRole)
	if err == nil {
		if manage && strings.EqualFold(staffRole, "organizer") {
			return nil
		}
		if !manage && (strings.EqualFold(staffRole, "organizer") || strings.EqualFold(staffRole, "warden") ||
			strings.EqualFold(staffRole, "moderator") || strings.EqualFold(staffRole, "event_moderator")) {
			return nil
		}
	}
	return c.Status(fiber.StatusForbidden).JSON(fiber.Map{"message": "Access denied: you do not manage this competition"})
}
