package middleware

import (
	"strings"
	"time"

	"github.com/ExoQuest/exoquest-competition-config-backend-go/internal/config"
	"github.com/gofiber/fiber/v2"
	"github.com/golang-jwt/jwt/v5"
)

// Competition admin-console cookie names. These are intentionally distinct from
// the Accounts platform cookies and from the competition arena cookies.
const (
	AccessCookieName    = "exq_comp_admin_access_token"
	OrganizerCookieName = "exq_comp_admin_organizer_token"
)

type JWTClaims struct {
	UserID             string `json:"userId"`
	LegacyID           string `json:"id,omitempty"`
	Username           string `json:"username"`
	Email              string `json:"email"`
	Role               string `json:"role"`
	CompetitionID      string `json:"competitionId,omitempty"`
	MustChangePassword bool   `json:"mustChangePassword,omitempty"`
	jwt.RegisteredClaims
}

func GenerateOrganizerAccessToken(userID, username, role, email, competitionID string, mustChangePassword bool) (string, error) {
	claims := JWTClaims{
		UserID:             userID,
		LegacyID:           userID,
		Username:           username,
		Role:               role,
		Email:              email,
		CompetitionID:      competitionID,
		MustChangePassword: mustChangePassword,
		RegisteredClaims: jwt.RegisteredClaims{
			ExpiresAt: jwt.NewNumericDate(time.Now().Add(7 * 24 * time.Hour)),
			IssuedAt:  jwt.NewNumericDate(time.Now()),
		},
	}
	token := jwt.NewWithClaims(jwt.SigningMethodHS256, claims)
	return token.SignedString([]byte(config.AppConfig.JWTSecret))
}

// AuthRequired guards organizer, staff and warden routes. It accepts only tokens
// whose role belongs to the competition staff hierarchy; arena participant tokens
// (role "user") are signed with the same secret and must not reach these APIs.
func AuthRequired(c *fiber.Ctx) error {
	if !authenticateOrganizer(c) {
		return nil
	}
	return c.Next()
}

// ApprovedAuthRequired verifies the organizer/staff token and, before calling
// the route handler, requires an active account on an approved competition.
func ApprovedAuthRequired(c *fiber.Ctx) error {
	if !authenticateOrganizer(c) {
		return nil
	}
	return RequireApprovedCompetition(c)
}

func authenticateOrganizer(c *fiber.Ctx) bool {
	tokenStr := extractToken(c)
	if tokenStr == "" {
		_ = c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{
			"message": "Authorization token required",
		})
		return false
	}

	cfg := config.AppConfig
	token, err := jwt.ParseWithClaims(tokenStr, &JWTClaims{}, func(t *jwt.Token) (any, error) {
		return []byte(cfg.JWTSecret), nil
	})

	if err != nil || !token.Valid {
		_ = c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{
			"message": "Invalid or expired authorization token",
		})
		return false
	}

	claims, ok := token.Claims.(*JWTClaims)
	if !ok {
		_ = c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{
			"message": "Invalid token payload",
		})
		return false
	}

	switch claims.Role {
	case "organizer", "warden", "moderator", "event_moderator", "admin", "superadmin":
	default:
		_ = c.Status(fiber.StatusForbidden).JSON(fiber.Map{
			"message": "Insufficient permissions",
		})
		return false
	}

	userID := claims.UserID
	if userID == "" {
		userID = claims.LegacyID
	}

	c.Locals("userId", userID)
	c.Locals("username", claims.Username)
	c.Locals("email", claims.Email)
	c.Locals("userEmail", claims.Email)
	c.Locals("role", claims.Role)
	c.Locals("userRole", claims.Role)
	c.Locals("competitionId", claims.CompetitionID)
	c.Locals("mustChangePassword", claims.MustChangePassword)

	return true
}

func OptionalAuth(c *fiber.Ctx) error {
	tokenStr := extractToken(c)
	if tokenStr == "" {
		return c.Next()
	}

	cfg := config.AppConfig
	token, err := jwt.ParseWithClaims(tokenStr, &JWTClaims{}, func(t *jwt.Token) (any, error) {
		return []byte(cfg.JWTSecret), nil
	})

	if err == nil && token.Valid {
		if claims, ok := token.Claims.(*JWTClaims); ok {
			userID := claims.UserID
			if userID == "" {
				userID = claims.LegacyID
			}
			c.Locals("userId", userID)
			c.Locals("username", claims.Username)
			c.Locals("email", claims.Email)
			c.Locals("userEmail", claims.Email)
			c.Locals("role", claims.Role)
			c.Locals("userRole", claims.Role)
			c.Locals("competitionId", claims.CompetitionID)
		}
	}

	return c.Next()
}

func extractToken(c *fiber.Ctx) string {
	authHeader := c.Get("Authorization")
	if strings.HasPrefix(authHeader, "Bearer ") {
		return strings.TrimPrefix(authHeader, "Bearer ")
	}

	for _, name := range []string{OrganizerCookieName, AccessCookieName} {
		if val := c.Cookies(name); val != "" {
			return val
		}
	}

	return ""
}
