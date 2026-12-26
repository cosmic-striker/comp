package participant

import (
	"context"
	"errors"
	"regexp"
	"strings"
	"time"

	"github.com/ExoQuest/exoquest-competition-backend-go/internal/config"
	"github.com/ExoQuest/exoquest-competition-backend-go/internal/database"
	"github.com/ExoQuest/exoquest-competition-backend-go/internal/middleware"
	"github.com/ExoQuest/exoquest-competition-backend-go/internal/repository/postgres"
	"github.com/gofiber/fiber/v2"
	"github.com/golang-jwt/jwt/v5"
)

var emailRegex = regexp.MustCompile(`^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$`)
var usernameRegex = regexp.MustCompile(`^[a-zA-Z0-9_]{3,30}$`)

type RegisterRequest struct {
	Username    string `json:"username"`
	Email       string `json:"email"`
	Password    string `json:"password"`
	FullName    string `json:"fullName"`
	CountryCode string `json:"countryCode"`
	Institution string `json:"institution,omitempty"`
}

type LoginRequest struct {
	Login    string `json:"login"` // username or email
	Password string `json:"password"`
}

type VerifyEmailRequest struct {
	Token string `json:"token"`
}

var partRepo = postgres.NewParticipantRepository()

func setParticipantCookies(c *fiber.Ctx, token string) {
	c.Cookie(&fiber.Cookie{
		Name:     middleware.AccessCookieName,
		Value:    token,
		Expires:  time.Now().Add(7 * 24 * time.Hour),
		HTTPOnly: false,
		SameSite: "Lax",
		Path:     "/",
	})
}

// Logout clears all competition product auth cookies.
// @Summary      Participant Logout
// @Tags         participant auth
// @Produce      json
// @Success      200 {object} map[string]interface{} "Success response"
// @Router       /auth/logout [post]
func Logout(c *fiber.Ctx) error {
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
	return c.JSON(fiber.Map{"success": true, "message": "Logged out"})
}

// Me returns the current session identity decoded from the JWT claims.
// @Summary      Get Current Participant
// @Tags         participant auth
// @Security     BearerAuth
// @Produce      json
// @Success      200 {object} map[string]interface{} "Success response"
// @Router       /auth/me [get]
func Me(c *fiber.Ctx) error {
	claims, ok := c.Locals("user").(*middleware.JWTClaims)
	if !ok || claims == nil {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"message": "Authentication required"})
	}
	userID := claims.UserID
	if userID == "" {
		userID = claims.LegacyID
	}
	role := claims.Role
	if role == "" {
		role = "user"
	}
	return c.JSON(fiber.Map{
		"user": fiber.Map{
			"id":            userID,
			"username":      claims.Username,
			"email":         claims.Email,
			"role":          role,
			"competitionId": claims.CompetitionID,
			"level":         1,
			"xp":            0,
		},
	})
}

// RegisterStandalone handles reusable standalone registration for competition participants
// @Summary      Register Participant
// @Tags         participant auth
// @Accept       json
// @Produce      json
// @Param        request body map[string]interface{} true "Request payload"
// @Success      200 {object} map[string]interface{} "Success response"
// @Router       /participant/register [post]
func RegisterStandalone(c *fiber.Ctx) error {
	var req RegisterRequest
	if err := c.BodyParser(&req); err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "Invalid request body"})
	}

	req.Email = strings.ToLower(strings.TrimSpace(req.Email))
	req.Username = strings.TrimSpace(req.Username)
	req.FullName = strings.TrimSpace(req.FullName)
	req.CountryCode = strings.ToUpper(strings.TrimSpace(req.CountryCode))

	if !emailRegex.MatchString(req.Email) {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "Valid email address is required"})
	}
	if !usernameRegex.MatchString(req.Username) {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "Username must be 3-30 alphanumeric characters or underscores"})
	}
	if len(req.Password) < 8 {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "Password must be at least 8 characters"})
	}
	if req.FullName == "" {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "Full name is required"})
	}
	if len(req.CountryCode) != 2 {
		req.CountryCode = "US"
	}

	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	// Check email and username uniqueness
	emailExists, usernameExists, err := partRepo.CheckUniqueness(ctx, req.Email, req.Username)
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Database query failed"})
	}
	if emailExists {
		return c.Status(fiber.StatusConflict).JSON(fiber.Map{"message": "An account with this email already exists"})
	}
	if usernameExists {
		return c.Status(fiber.StatusConflict).JSON(fiber.Map{"message": "This username is already taken"})
	}

	// Self-contained participant accounts are activated immediately; this product
	// has no external identity provider or email verification dependency.
	autoVerify := true

	participantID, _, verificationToken, err := partRepo.RegisterStandalone(
		ctx, req.FullName, req.Username, req.Email, req.Password,
		req.CountryCode, req.Institution, autoVerify,
	)
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Failed to register participant"})
	}

	database.LogActivity(participantID, req.Username, "participant", "auth", "register", "success", c.IP(), c.Get("User-Agent"), map[string]any{
		"email":        req.Email,
		"identityType": "standalone",
	})

	return c.Status(fiber.StatusCreated).JSON(fiber.Map{
		"message":           "Participant registration successful",
		"participantId":     participantID,
		"verified":          autoVerify,
		"verificationToken": verificationToken, // surfaced in dev for instant testing
	})
}

// VerifyEmail marks a standalone identity as verified
// @Summary      Verify Participant Email
// @Tags         participant auth
// @Accept       json
// @Produce      json
// @Param        request body map[string]interface{} true "Request payload"
// @Success      200 {object} map[string]interface{} "Success response"
// @Router       /participant/verify-email [post]
func VerifyEmail(c *fiber.Ctx) error {
	var req VerifyEmailRequest
	if err := c.BodyParser(&req); err != nil || strings.TrimSpace(req.Token) == "" {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "Valid verification token required"})
	}

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	err := partRepo.VerifyEmail(ctx, strings.TrimSpace(req.Token))
	if err != nil {
		if errors.Is(err, postgres.ErrInvalidVerification) {
			return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "Invalid or expired verification token"})
		}
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Failed to verify email"})
	}

	return c.JSON(fiber.Map{"message": "Email verified successfully! You can now participate in tournaments."})
}

// LoginStandalone authenticates a participant and issues an interoperable JWT
// @Summary      Participant Login
// @Tags         participant auth
// @Accept       json
// @Produce      json
// @Param        request body map[string]interface{} true "Request payload"
// @Success      200 {object} map[string]interface{} "Success response"
// @Router       /participant/login [post]
func LoginStandalone(c *fiber.Ctx) error {
	var req LoginRequest
	if err := c.BodyParser(&req); err != nil || strings.TrimSpace(req.Login) == "" || req.Password == "" {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "Login and password are required"})
	}

	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	identity, profile, err := partRepo.Login(ctx, req.Login, req.Password)
	if err != nil {
		if errors.Is(err, postgres.ErrInvalidCredentials) {
			return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"message": "Invalid email/username or password"})
		}
		if errors.Is(err, postgres.ErrEmailNotVerified) {
			return c.Status(fiber.StatusForbidden).JSON(fiber.Map{"message": "Please verify your email before logging in"})
		}
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Failed to process login"})
	}

	// Issue standard JWT matching platform middleware
	claims := jwt.MapClaims{
		"id":            identity.ParticipantID,
		"userId":        identity.ParticipantID,
		"participantId": identity.ParticipantID,
		"username":      identity.Username,
		"email":         identity.Email,
		"role":          "user",
		"identityType":  identity.IdentityType,
		"exp":           time.Now().Add(7 * 24 * time.Hour).Unix(),
		"iat":           time.Now().Unix(),
	}

	token := jwt.NewWithClaims(jwt.SigningMethodHS256, claims)
	tokenString, err := token.SignedString([]byte(config.AppConfig.JWTSecret))
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Failed to generate token"})
	}

	setParticipantCookies(c, tokenString)

	return c.JSON(fiber.Map{
		"token": tokenString,
		"user": fiber.Map{
			"id":          identity.ParticipantID,
			"username":    identity.Username,
			"email":       identity.Email,
			"fullName":    profile.FullName,
			"countryCode": profile.CountryCode,
			"role":        "user",
		},
	})
}
