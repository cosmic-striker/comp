package middleware

import (
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/ExoQuest/exoquest-competition-backend-go/internal/config"
	"github.com/gofiber/fiber/v2"
)

func setupAuthConfig(t *testing.T) {
	t.Helper()
	old := config.AppConfig
	config.AppConfig = &config.Config{
		JWTSecret:        strings.Repeat("a", 32),
		JWTRefreshSecret: strings.Repeat("b", 32),
	}
	t.Cleanup(func() { config.AppConfig = old })
}

func TestGenerateAccessTokenRoundTrip(t *testing.T) {
	setupAuthConfig(t)
	token, err := GenerateAccessToken("user-1", "alice", "user", "alice@example.com")
	if err != nil {
		t.Fatalf("GenerateAccessToken returned error: %v", err)
	}
	claims, err := ParseToken(token, config.AppConfig.JWTSecret)
	if err != nil {
		t.Fatalf("ParseToken returned error: %v", err)
	}
	if claims.UserID != "user-1" || claims.Username != "alice" || claims.Role != "user" || claims.Email != "alice@example.com" {
		t.Fatalf("unexpected claims: %+v", claims)
	}
}

func TestParseTokenRejectsWrongSecret(t *testing.T) {
	setupAuthConfig(t)
	token, err := GenerateAccessToken("user-1", "alice", "user", "alice@example.com")
	if err != nil {
		t.Fatalf("GenerateAccessToken returned error: %v", err)
	}
	if _, err := ParseToken(token, strings.Repeat("c", 32)); err == nil {
		t.Fatal("expected ParseToken to reject wrong secret")
	}
}

func TestGenerateRefreshTokenUsesRefreshSecretAndSessionVersion(t *testing.T) {
	setupAuthConfig(t)
	token, err := GenerateRefreshToken("user-1", "alice", "user", 7)
	if err != nil {
		t.Fatalf("GenerateRefreshToken returned error: %v", err)
	}
	if _, err := ParseToken(token, config.AppConfig.JWTSecret); err == nil {
		t.Fatal("expected refresh token to fail validation with access secret")
	}
	claims, err := ParseToken(token, config.AppConfig.JWTRefreshSecret)
	if err != nil {
		t.Fatalf("ParseToken with refresh secret returned error: %v", err)
	}
	if claims.SessionVersion != 7 {
		t.Fatalf("expected sessionVersion 7, got %d", claims.SessionVersion)
	}
}

func TestGenerateOrganizerAccessTokenIncludesCompetitionID(t *testing.T) {
	setupAuthConfig(t)
	token, err := GenerateOrganizerAccessToken("user-1", "warden", "warden", "w@example.com", "comp-9")
	if err != nil {
		t.Fatalf("GenerateOrganizerAccessToken returned error: %v", err)
	}
	claims, err := ParseToken(token, config.AppConfig.JWTSecret)
	if err != nil {
		t.Fatalf("ParseToken returned error: %v", err)
	}
	if claims.CompetitionID != "comp-9" {
		t.Fatalf("expected competitionId comp-9, got %q", claims.CompetitionID)
	}
}

func TestAuthRequiredRejectsMissingToken(t *testing.T) {
	setupAuthConfig(t)
	app := fiber.New()
	app.Get("/protected", AuthRequired, func(c *fiber.Ctx) error { return c.SendStatus(200) })

	resp, err := app.Test(httptest.NewRequest("GET", "/protected", nil))
	if err != nil {
		t.Fatalf("app.Test failed: %v", err)
	}
	if resp.StatusCode != fiber.StatusUnauthorized {
		t.Fatalf("expected 401, got %d", resp.StatusCode)
	}
}

func TestAuthRequiredAcceptsBearerTokenAndSetsLocals(t *testing.T) {
	setupAuthConfig(t)
	token, err := GenerateAccessToken("user-1", "alice", "user", "alice@example.com")
	if err != nil {
		t.Fatalf("GenerateAccessToken returned error: %v", err)
	}
	app := fiber.New()
	app.Get("/protected", AuthRequired, func(c *fiber.Ctx) error {
		if c.Locals("userId") != "user-1" || c.Locals("role") != "user" {
			return c.SendStatus(500)
		}
		return c.SendStatus(200)
	})

	req := httptest.NewRequest("GET", "/protected", nil)
	req.Header.Set("Authorization", "Bearer "+token)
	resp, err := app.Test(req)
	if err != nil {
		t.Fatalf("app.Test failed: %v", err)
	}
	if resp.StatusCode != fiber.StatusOK {
		t.Fatalf("expected 200, got %d", resp.StatusCode)
	}
}

func TestOptionalAuthAllowsAnonymousRequest(t *testing.T) {
	setupAuthConfig(t)
	app := fiber.New()
	app.Get("/open", OptionalAuth, func(c *fiber.Ctx) error { return c.SendStatus(200) })

	resp, err := app.Test(httptest.NewRequest("GET", "/open", nil))
	if err != nil {
		t.Fatalf("app.Test failed: %v", err)
	}
	if resp.StatusCode != fiber.StatusOK {
		t.Fatalf("expected 200, got %d", resp.StatusCode)
	}
}

func TestRequireRoleRejectsDifferentRole(t *testing.T) {
	app := fiber.New()
	app.Get("/admin", func(c *fiber.Ctx) error {
		c.Locals("userRole", "user")
		return c.Next()
	}, RequireRole("admin"), func(c *fiber.Ctx) error { return c.SendStatus(200) })

	resp, err := app.Test(httptest.NewRequest("GET", "/admin", nil))
	if err != nil {
		t.Fatalf("app.Test failed: %v", err)
	}
	if resp.StatusCode != fiber.StatusForbidden {
		t.Fatalf("expected 403, got %d", resp.StatusCode)
	}
}

func TestRequireRoleAllowsSuperadmin(t *testing.T) {
	app := fiber.New()
	app.Get("/admin", func(c *fiber.Ctx) error {
		c.Locals("userRole", "superadmin")
		return c.Next()
	}, RequireRole("admin"), func(c *fiber.Ctx) error { return c.SendStatus(200) })

	resp, err := app.Test(httptest.NewRequest("GET", "/admin", nil))
	if err != nil {
		t.Fatalf("app.Test failed: %v", err)
	}
	if resp.StatusCode != fiber.StatusOK {
		t.Fatalf("expected 200, got %d", resp.StatusCode)
	}
}

func TestSecurityHeadersAreSet(t *testing.T) {
	app := fiber.New()
	app.Use(SecurityHeaders())
	app.Get("/", func(c *fiber.Ctx) error { return c.SendStatus(200) })

	resp, err := app.Test(httptest.NewRequest("GET", "/", nil))
	if err != nil {
		t.Fatalf("app.Test failed: %v", err)
	}
	if resp.Header.Get("X-Content-Type-Options") != "nosniff" {
		t.Fatalf("expected nosniff header, got %q", resp.Header.Get("X-Content-Type-Options"))
	}
}
