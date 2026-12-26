package middleware

import (
	"context"
	"strings"
	"time"

	"github.com/ExoQuest/exoquest-competition-backend-go/internal/config"
	"github.com/gofiber/fiber/v2"
	"github.com/golang-jwt/jwt/v5"
	"github.com/google/uuid"
)

// Competition-product scoped cookie names. These never overlap with the Accounts
// platform cookies or the Competitions admin console cookies.
const (
	AccessCookieName    = "exq_comp_access_token"
	OrganizerCookieName = "exq_comp_organizer_token"
	RefreshCookieName   = "exq_comp_refresh_token"
	DeviceCookieName    = "exq_comp_device_id"
	CSRFCookieName      = "XSRF-TOKEN"
)

type JWTClaims struct {
	UserID         string `json:"userId"`
	LegacyID       string `json:"id,omitempty"`
	Username       string `json:"username"`
	Role           string `json:"role"`
	Email          string `json:"email"`
	CompetitionID  string `json:"competitionId,omitempty"`
	SessionID      string `json:"sid,omitempty"`
	SessionVersion int    `json:"sessionVersion,omitempty"`
	jwt.RegisteredClaims
}

// SessionValidator is installed by the participant auth module so middleware can
// reject access tokens whose server-side session has been revoked or expired.
var SessionValidator func(ctx context.Context, sessionID string) (bool, error)

func SetSessionValidator(validator func(ctx context.Context, sessionID string) (bool, error)) {
	SessionValidator = validator
}

func validateParticipantSession(ctx context.Context, claims *JWTClaims) bool {
	if claims == nil || claims.SessionID == "" || SessionValidator == nil {
		return true
	}
	if ctx == nil {
		ctx = context.Background()
	}
	checkCtx, cancel := context.WithTimeout(ctx, 2*time.Second)
	defer cancel()
	active, err := SessionValidator(checkCtx, claims.SessionID)
	return err == nil && active
}

func GenerateAccessToken(userID, username, role, email string) (string, error) {
	claims := JWTClaims{
		UserID:   userID,
		LegacyID: userID,
		Username: username,
		Role:     role,
		Email:    email,
		RegisteredClaims: jwt.RegisteredClaims{
			ExpiresAt: jwt.NewNumericDate(time.Now().Add(24 * time.Hour)),
			IssuedAt:  jwt.NewNumericDate(time.Now()),
		},
	}
	token := jwt.NewWithClaims(jwt.SigningMethodHS256, claims)
	return token.SignedString([]byte(config.AppConfig.JWTSecret))
}

func GenerateParticipantAccessToken(userID, username, email, sessionID string) (string, error) {
	claims := JWTClaims{
		UserID:    userID,
		LegacyID:  userID,
		Username:  username,
		Role:      "user",
		Email:     email,
		SessionID: sessionID,
		RegisteredClaims: jwt.RegisteredClaims{
			ExpiresAt: jwt.NewNumericDate(time.Now().Add(15 * time.Minute)),
			IssuedAt:  jwt.NewNumericDate(time.Now()),
		},
	}
	token := jwt.NewWithClaims(jwt.SigningMethodHS256, claims)
	return token.SignedString([]byte(config.AppConfig.JWTSecret))
}

func GenerateOrganizerAccessToken(userID, username, role, email, competitionID string) (string, error) {
	claims := JWTClaims{
		UserID:        userID,
		LegacyID:      userID,
		Username:      username,
		Role:          role,
		Email:         email,
		CompetitionID: competitionID,
		RegisteredClaims: jwt.RegisteredClaims{
			ExpiresAt: jwt.NewNumericDate(time.Now().Add(7 * 24 * time.Hour)),
			IssuedAt:  jwt.NewNumericDate(time.Now()),
		},
	}
	token := jwt.NewWithClaims(jwt.SigningMethodHS256, claims)
	return token.SignedString([]byte(config.AppConfig.JWTSecret))
}

func GenerateRefreshToken(userID, username, role string, sessionVersion int) (string, error) {
	claims := JWTClaims{
		UserID:         userID,
		Username:       username,
		Role:           role,
		SessionVersion: sessionVersion,
		RegisteredClaims: jwt.RegisteredClaims{
			ID:        uuid.NewString(),
			ExpiresAt: jwt.NewNumericDate(time.Now().Add(30 * 24 * time.Hour)),
			IssuedAt:  jwt.NewNumericDate(time.Now()),
		},
	}
	token := jwt.NewWithClaims(jwt.SigningMethodHS256, claims)
	return token.SignedString([]byte(config.AppConfig.JWTRefreshSecret))
}

func ParseToken(tokenStr, secret string) (*JWTClaims, error) {
	token, err := jwt.ParseWithClaims(
		tokenStr,
		&JWTClaims{},
		func(t *jwt.Token) (interface{}, error) {
			return []byte(secret), nil
		},
		jwt.WithValidMethods([]string{jwt.SigningMethodHS256.Alg()}),
	)
	if err != nil {
		return nil, err
	}
	if claims, ok := token.Claims.(*JWTClaims); ok && token.Valid {
		return claims, nil
	}
	return nil, jwt.ErrSignatureInvalid
}

func extractToken(c *fiber.Ctx) string {
	token := c.Cookies(OrganizerCookieName)
	if token == "" {
		token = c.Cookies(AccessCookieName)
	}
	if token == "" {
		authHeader := c.Get("Authorization")
		if strings.HasPrefix(authHeader, "Bearer ") {
			token = strings.TrimPrefix(authHeader, "Bearer ")
		}
	}
	return token
}

func AuthRequired(c *fiber.Ctx) error {
	token := extractToken(c)

	if token == "" {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{
			"message": "Authentication required",
		})
	}

	claims, err := ParseToken(token, config.AppConfig.JWTSecret)
	if err != nil || !validateParticipantSession(c.UserContext(), claims) {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{
			"message": "Invalid or expired token",
		})
	}

	userID := claims.UserID
	if userID == "" {
		userID = claims.LegacyID
	}

	c.Locals("user", claims)
	c.Locals("userId", userID)
	c.Locals("userRole", claims.Role)
	c.Locals("role", claims.Role)
	c.Locals("username", claims.Username)
	c.Locals("competitionId", claims.CompetitionID)
	return c.Next()
}

func OptionalAuth(c *fiber.Ctx) error {
	token := extractToken(c)

	if token != "" {
		if claims, err := ParseToken(token, config.AppConfig.JWTSecret); err == nil && validateParticipantSession(c.UserContext(), claims) {
			userID := claims.UserID
			if userID == "" {
				userID = claims.LegacyID
			}
			c.Locals("user", claims)
			c.Locals("userId", userID)
			c.Locals("userRole", claims.Role)
			c.Locals("role", claims.Role)
			c.Locals("username", claims.Username)
			c.Locals("competitionId", claims.CompetitionID)
		}
	}
	return c.Next()
}

func RequireRole(roles ...string) fiber.Handler {
	return func(c *fiber.Ctx) error {
		userRole, ok := c.Locals("userRole").(string)
		if !ok || userRole == "" {
			return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"message": "Authentication required"})
		}

		for _, role := range roles {
			if userRole == role || userRole == "superadmin" {
				return c.Next()
			}
		}

		return c.Status(fiber.StatusForbidden).JSON(fiber.Map{"message": "Insufficient permissions"})
	}
}
