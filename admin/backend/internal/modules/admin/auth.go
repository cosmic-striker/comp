package admin

import (
	"context"
	"errors"
	"fmt"
	"log"
	"strings"
	"time"

	"github.com/ExoQuest/exoquest-competition-config-backend-go/internal/config"
	"github.com/ExoQuest/exoquest-competition-config-backend-go/internal/database"
	"github.com/ExoQuest/exoquest-competition-config-backend-go/internal/middleware"
	"github.com/gofiber/fiber/v2"
	"golang.org/x/crypto/bcrypt"
)

// BootstrapPlatformAdmin creates the first platform administrator from the
// BOOTSTRAP_ADMIN_* environment variables. It only runs when the
// competition.platform_admins table is empty, so it never overwrites an
// existing installation and no default credentials are baked into the image.
func BootstrapPlatformAdmin(cfg *config.Config) error {
	if database.CompPool == nil {
		return errors.New("database not initialized")
	}

	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	var count int
	if err := database.CompPool.QueryRow(ctx, `SELECT COUNT(*) FROM competition.platform_admins`).Scan(&count); err != nil {
		return fmt.Errorf("failed to inspect platform_admins: %w", err)
	}
	if count > 0 {
		log.Printf("[Config Admin] Platform administrators present (%d); skipping bootstrap", count)
		return nil
	}

	username := strings.TrimSpace(cfg.BootstrapAdminUsername)
	email := strings.TrimSpace(cfg.BootstrapAdminEmail)
	password := cfg.BootstrapAdminPassword
	if username == "" || email == "" || password == "" {
		return errors.New("no platform administrator exists; set BOOTSTRAP_ADMIN_USERNAME, BOOTSTRAP_ADMIN_EMAIL and BOOTSTRAP_ADMIN_PASSWORD to create the first one")
	}
	if len(username) > 64 {
		return errors.New("BOOTSTRAP_ADMIN_USERNAME must be at most 64 characters")
	}
	if len(password) < 8 {
		return errors.New("BOOTSTRAP_ADMIN_PASSWORD must be at least 8 characters")
	}
	if !strings.Contains(email, "@") {
		return errors.New("BOOTSTRAP_ADMIN_EMAIL must be a valid email address")
	}

	hash, err := bcrypt.GenerateFromPassword([]byte(password), bcrypt.DefaultCost)
	if err != nil {
		return fmt.Errorf("failed to hash bootstrap admin password: %w", err)
	}

	var id string
	err = database.CompPool.QueryRow(ctx, `
		INSERT INTO competition.platform_admins (username, email, password_hash, role, status)
		VALUES ($1, $2, $3, 'superadmin', 'active')
		RETURNING id::text
	`, username, email, string(hash)).Scan(&id)
	if err != nil {
		return fmt.Errorf("failed to create bootstrap platform administrator: %w", err)
	}
	log.Printf("[Config Admin] Bootstrapped platform administrator %q (%s) id=%s", username, email, id)
	return nil
}

type adminProfile struct {
	ID          string     `json:"id"`
	Username    string     `json:"username"`
	Email       string     `json:"email"`
	Role        string     `json:"role"`
	Status      string     `json:"status"`
	LastLoginAt *time.Time `json:"lastLoginAt"`
	CreatedAt   time.Time  `json:"createdAt"`
}

// AdminLogin authenticates a platform administrator against
// competition.platform_admins and issues a non-competition-scoped session token.
// POST /api/admin/login
// @Summary      Admin Login
// @Tags         admin auth
// @Accept       json
// @Produce      json
// @Param        request body map[string]interface{} true "Request payload"
// @Success      200 {object} map[string]interface{} "Success response"
// @Router       /admin/login [post]
func AdminLogin(c *fiber.Ctx) error {
	var body struct {
		Username string `json:"username"`
		Login    string `json:"login"`
		Email    string `json:"email"`
		Password string `json:"password"`
	}
	if err := c.BodyParser(&body); err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "Invalid request payload"})
	}
	identifier := strings.TrimSpace(body.Username)
	if identifier == "" {
		identifier = strings.TrimSpace(body.Login)
	}
	if identifier == "" {
		identifier = strings.TrimSpace(body.Email)
	}
	password := body.Password
	if identifier == "" || password == "" {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "Username and password are required"})
	}
	if database.CompPool == nil {
		return c.Status(fiber.StatusServiceUnavailable).JSON(fiber.Map{"message": "Database unavailable"})
	}

	ctx, cancel := context.WithTimeout(context.Background(), 8*time.Second)
	defer cancel()

	var p adminProfile
	var passwordHash string
	err := database.CompPool.QueryRow(ctx, `
		SELECT id::text, username, email, password_hash, role, status, last_login_at, created_at
		FROM competition.platform_admins
		WHERE lower(username) = lower($1) OR lower(email) = lower($1)
		LIMIT 1
	`, identifier).Scan(&p.ID, &p.Username, &p.Email, &passwordHash, &p.Role, &p.Status, &p.LastLoginAt, &p.CreatedAt)
	if err != nil {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"message": "Invalid username or password"})
	}
	if p.Status != "active" {
		return c.Status(fiber.StatusForbidden).JSON(fiber.Map{"message": "This administrator account is suspended"})
	}
	if bcrypt.CompareHashAndPassword([]byte(passwordHash), []byte(password)) != nil {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"message": "Invalid username or password"})
	}

	token, err := middleware.GenerateAdminAccessToken(p.ID, p.Username, p.Role, p.Email)
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Failed to generate authorization token"})
	}

	now := time.Now().UTC()
	if _, err := database.CompPool.Exec(ctx, `UPDATE competition.platform_admins SET last_login_at = $2, updated_at = $2 WHERE id::text = $1`, p.ID, now); err != nil {
		log.Printf("[Config Admin] failed to update last_login_at for %s: %v", p.ID, err)
	}
	p.LastLoginAt = &now

	middleware.SetAuthCookies(c, token)

	return c.JSON(fiber.Map{
		"success": true,
		"token":   token,
		"admin":   p,
	})
}

// AdminMe returns the currently authenticated platform administrator.
// GET /api/admin/me (behind middleware.AdminRequired)
// @Summary      Get Current Admin
// @Tags         admin auth
// @Security     BearerAuth
// @Produce      json
// @Success      200 {object} map[string]interface{} "Success response"
// @Router       /admin/me [get]
func AdminMe(c *fiber.Ctx) error {
	userID, _ := c.Locals("userId").(string)
	if userID == "" {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"message": "Authentication required"})
	}
	if database.CompPool == nil {
		return c.Status(fiber.StatusServiceUnavailable).JSON(fiber.Map{"message": "Database unavailable"})
	}

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	var p adminProfile
	err := database.CompPool.QueryRow(ctx, `
		SELECT id::text, username, email, role, status, last_login_at, created_at
		FROM competition.platform_admins
		WHERE id::text = $1
		LIMIT 1
	`, userID).Scan(&p.ID, &p.Username, &p.Email, &p.Role, &p.Status, &p.LastLoginAt, &p.CreatedAt)
	if err != nil {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"message": "Administrator account not found"})
	}

	return c.JSON(fiber.Map{"admin": p})
}

// AdminLogout clears the competition admin-console auth cookies.
// POST /api/admin/logout
// @Summary      Admin Logout
// @Tags         admin auth
// @Produce      json
// @Success      200 {object} map[string]interface{} "Success response"
// @Router       /admin/logout [post]
func AdminLogout(c *fiber.Ctx) error {
	middleware.ClearAuthCookies(c)
	return c.JSON(fiber.Map{"success": true, "message": "Logged out"})
}
