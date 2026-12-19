package middleware

import (
	"time"

	"github.com/ExoQuest/exoquest-competition-config-backend-go/internal/config"
	"github.com/gofiber/fiber/v2"
	"github.com/golang-jwt/jwt/v5"
)

// GenerateAdminAccessToken issues a platform-administrator session token. The
// token is deliberately not scoped to a competition, so it satisfies AdminRequired.
func GenerateAdminAccessToken(userID, username, role, email string) (string, error) {
	if role != "admin" && role != "superadmin" {
		role = "admin"
	}
	claims := JWTClaims{
		UserID:   userID,
		LegacyID: userID,
		Username: username,
		Role:     role,
		Email:    email,
		RegisteredClaims: jwt.RegisteredClaims{
			ExpiresAt: jwt.NewNumericDate(time.Now().Add(7 * 24 * time.Hour)),
			IssuedAt:  jwt.NewNumericDate(time.Now()),
		},
	}
	token := jwt.NewWithClaims(jwt.SigningMethodHS256, claims)
	return token.SignedString([]byte(config.AppConfig.JWTSecret))
}

// SetAuthCookies writes the competition admin-console session cookies so both
// browser clients and API clients can use the same session.
func SetAuthCookies(c *fiber.Ctx, token string) {
	for _, name := range []string{AccessCookieName, OrganizerCookieName} {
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

// ClearAuthCookies removes every competition admin-console auth cookie.
func ClearAuthCookies(c *fiber.Ctx) {
	for _, name := range []string{AccessCookieName, OrganizerCookieName} {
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
}

// AdminRequired guards the platform-admin API (/api/admin/*). It accepts only tokens signed with the
// shared JWT_SECRET whose role is admin or superadmin and that are NOT scoped to a competition, so an
// organizer/warden token (which carries competitionId) can never reach these routes.
func AdminRequired(c *fiber.Ctx) error {
	tokenStr := extractToken(c)
	if tokenStr == "" {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"message": "Authorization token required"})
	}
	claims := &JWTClaims{}
	token, err := jwt.ParseWithClaims(tokenStr, claims, func(t *jwt.Token) (any, error) {
		return []byte(config.AppConfig.JWTSecret), nil
	}, jwt.WithValidMethods([]string{jwt.SigningMethodHS256.Alg()}))
	if err != nil || !token.Valid {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"message": "Invalid or expired authorization token"})
	}
	if (claims.Role != "admin" && claims.Role != "superadmin") || claims.CompetitionID != "" {
		return c.Status(fiber.StatusForbidden).JSON(fiber.Map{"message": "Access denied: platform administrator required"})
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
	return c.Next()
}
