package middleware

import (
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/ExoQuest/exoquest-competition-config-backend-go/internal/config"
	"github.com/gofiber/fiber/v2"
)

func setupAuthConfig(t *testing.T) {
	t.Helper()
	old := config.AppConfig
	config.AppConfig = &config.Config{
		JWTSecret: strings.Repeat("a", 32),
	}
	t.Cleanup(func() { config.AppConfig = old })
}

func TestGenerateOrganizerAccessTokenRoundTrip(t *testing.T) {
	setupAuthConfig(t)
	token, err := GenerateOrganizerAccessToken("org-1", "org", "organizer", "org@example.com", "comp-1", true)
	if err != nil {
		t.Fatalf("GenerateOrganizerAccessToken returned error: %v", err)
	}
	claims := &JWTClaims{}
	if _, err := parseForTest(token, claims); err != nil {
		t.Fatalf("failed to parse generated token: %v", err)
	}
	if claims.UserID != "org-1" || claims.CompetitionID != "comp-1" || !claims.MustChangePassword {
		t.Fatalf("unexpected claims: %+v", claims)
	}
}

func TestGenerateAdminAccessTokenForcesAdminRole(t *testing.T) {
	setupAuthConfig(t)
	token, err := GenerateAdminAccessToken("admin-1", "root", "user", "root@example.com")
	if err != nil {
		t.Fatalf("GenerateAdminAccessToken returned error: %v", err)
	}
	claims := &JWTClaims{}
	if _, err := parseForTest(token, claims); err != nil {
		t.Fatalf("failed to parse generated token: %v", err)
	}
	if claims.Role != "admin" {
		t.Fatalf("expected role admin, got %q", claims.Role)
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

func TestAuthRequiredRejectsParticipantRole(t *testing.T) {
	setupAuthConfig(t)
	token, err := GenerateOrganizerAccessToken("u-1", "u", "user", "u@example.com", "", false)
	if err != nil {
		t.Fatalf("GenerateOrganizerAccessToken returned error: %v", err)
	}
	app := fiber.New()
	app.Get("/protected", AuthRequired, func(c *fiber.Ctx) error { return c.SendStatus(200) })

	req := httptest.NewRequest("GET", "/protected", nil)
	req.Header.Set("Authorization", "Bearer "+token)
	resp, err := app.Test(req)
	if err != nil {
		t.Fatalf("app.Test failed: %v", err)
	}
	if resp.StatusCode != fiber.StatusForbidden {
		t.Fatalf("expected 403, got %d", resp.StatusCode)
	}
}

func TestAuthRequiredAcceptsOrganizerCookie(t *testing.T) {
	setupAuthConfig(t)
	token, err := GenerateOrganizerAccessToken("org-1", "org", "organizer", "org@example.com", "comp-1", false)
	if err != nil {
		t.Fatalf("GenerateOrganizerAccessToken returned error: %v", err)
	}
	app := fiber.New()
	app.Get("/protected", AuthRequired, func(c *fiber.Ctx) error {
		if c.Locals("userId") != "org-1" || c.Locals("competitionId") != "comp-1" {
			return c.SendStatus(500)
		}
		return c.SendStatus(200)
	})

	req := httptest.NewRequest("GET", "/protected", nil)
	req.Header.Set("Cookie", OrganizerCookieName+"="+token)
	resp, err := app.Test(req)
	if err != nil {
		t.Fatalf("app.Test failed: %v", err)
	}
	if resp.StatusCode != fiber.StatusOK {
		t.Fatalf("expected 200, got %d", resp.StatusCode)
	}
}

func TestAdminRequiredRejectsCompetitionScopedAdminToken(t *testing.T) {
	setupAuthConfig(t)
	token, err := GenerateOrganizerAccessToken("admin-1", "root", "admin", "root@example.com", "comp-1", false)
	if err != nil {
		t.Fatalf("GenerateOrganizerAccessToken returned error: %v", err)
	}
	app := fiber.New()
	app.Get("/admin", AdminRequired, func(c *fiber.Ctx) error { return c.SendStatus(200) })

	req := httptest.NewRequest("GET", "/admin", nil)
	req.Header.Set("Authorization", "Bearer "+token)
	resp, err := app.Test(req)
	if err != nil {
		t.Fatalf("app.Test failed: %v", err)
	}
	if resp.StatusCode != fiber.StatusForbidden {
		t.Fatalf("expected 403, got %d", resp.StatusCode)
	}
}

func TestAdminRequiredAcceptsPlatformAdminToken(t *testing.T) {
	setupAuthConfig(t)
	token, err := GenerateAdminAccessToken("admin-1", "root", "superadmin", "root@example.com")
	if err != nil {
		t.Fatalf("GenerateAdminAccessToken returned error: %v", err)
	}
	app := fiber.New()
	app.Get("/admin", AdminRequired, func(c *fiber.Ctx) error {
		if c.Locals("role") != "superadmin" {
			return c.SendStatus(500)
		}
		return c.SendStatus(200)
	})

	req := httptest.NewRequest("GET", "/admin", nil)
	req.Header.Set("Authorization", "Bearer "+token)
	resp, err := app.Test(req)
	if err != nil {
		t.Fatalf("app.Test failed: %v", err)
	}
	if resp.StatusCode != fiber.StatusOK {
		t.Fatalf("expected 200, got %d", resp.StatusCode)
	}
}

func TestSetAuthCookiesSetsBothCookieNames(t *testing.T) {
	app := fiber.New()
	app.Get("/set", func(c *fiber.Ctx) error {
		SetAuthCookies(c, "tok")
		return c.SendStatus(200)
	})

	resp, err := app.Test(httptest.NewRequest("GET", "/set", nil))
	if err != nil {
		t.Fatalf("app.Test failed: %v", err)
	}
	cookies := resp.Header.Values("Set-Cookie")
	joined := strings.Join(cookies, "\n")
	if !strings.Contains(joined, AccessCookieName+"=tok") || !strings.Contains(joined, OrganizerCookieName+"=tok") {
		t.Fatalf("expected both auth cookies, got %q", joined)
	}
}

func TestClearAuthCookiesClearsBothCookieNames(t *testing.T) {
	app := fiber.New()
	app.Get("/clear", func(c *fiber.Ctx) error {
		ClearAuthCookies(c)
		return c.SendStatus(200)
	})

	resp, err := app.Test(httptest.NewRequest("GET", "/clear", nil))
	if err != nil {
		t.Fatalf("app.Test failed: %v", err)
	}
	joined := strings.ToLower(strings.Join(resp.Header.Values("Set-Cookie"), "\n"))
	if strings.Count(joined, "expires=") < 2 {
		t.Fatalf("expected both cookies to be expired, got %q", joined)
	}
}
