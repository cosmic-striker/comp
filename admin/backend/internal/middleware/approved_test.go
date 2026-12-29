package middleware

import (
	"net/http/httptest"
	"testing"

	"github.com/ExoQuest/exoquest-competition-config-backend-go/internal/database"
	"github.com/gofiber/fiber/v2"
)

func TestApprovedAuthRequiredRejectsMissingToken(t *testing.T) {
	setupAuthConfig(t)
	app := fiber.New()
	app.Get("/protected", ApprovedAuthRequired, func(c *fiber.Ctx) error { return c.SendStatus(200) })

	resp, err := app.Test(httptest.NewRequest("GET", "/protected", nil))
	if err != nil {
		t.Fatalf("app.Test failed: %v", err)
	}
	if resp.StatusCode != fiber.StatusUnauthorized {
		t.Fatalf("expected 401, got %d", resp.StatusCode)
	}
}

func TestApprovedAuthRequiredRejectsParticipantRole(t *testing.T) {
	setupAuthConfig(t)
	token, err := GenerateOrganizerAccessToken("u-1", "u", "user", "u@example.com", "comp-1", false)
	if err != nil {
		t.Fatalf("GenerateOrganizerAccessToken returned error: %v", err)
	}
	app := fiber.New()
	app.Get("/protected", ApprovedAuthRequired, func(c *fiber.Ctx) error { return c.SendStatus(200) })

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

func TestApprovedAuthRequiredAllowsPlatformAdminWithoutCompetitionScope(t *testing.T) {
	setupAuthConfig(t)
	token, err := GenerateAdminAccessToken("admin-1", "root", "superadmin", "root@example.com")
	if err != nil {
		t.Fatalf("GenerateAdminAccessToken returned error: %v", err)
	}
	app := fiber.New()
	app.Get("/protected", ApprovedAuthRequired, func(c *fiber.Ctx) error { return c.SendStatus(200) })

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

func TestApprovedAuthRequiredRejectsOrganizerWithoutCompetitionScope(t *testing.T) {
	setupAuthConfig(t)
	token, err := GenerateOrganizerAccessToken("org-1", "org", "organizer", "org@example.com", "", false)
	if err != nil {
		t.Fatalf("GenerateOrganizerAccessToken returned error: %v", err)
	}
	app := fiber.New()
	app.Get("/protected", ApprovedAuthRequired, func(c *fiber.Ctx) error { return c.SendStatus(200) })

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

func TestApprovedAuthRequiredFailsClosedWithoutDatabase(t *testing.T) {
	setupAuthConfig(t)
	oldPool := database.CompPool
	database.CompPool = nil
	t.Cleanup(func() { database.CompPool = oldPool })

	token, err := GenerateOrganizerAccessToken("org-1", "org", "organizer", "org@example.com", "comp-1", false)
	if err != nil {
		t.Fatalf("GenerateOrganizerAccessToken returned error: %v", err)
	}
	app := fiber.New()
	app.Get("/protected", ApprovedAuthRequired, func(c *fiber.Ctx) error { return c.SendStatus(200) })

	req := httptest.NewRequest("GET", "/protected", nil)
	req.Header.Set("Authorization", "Bearer "+token)
	resp, err := app.Test(req)
	if err != nil {
		t.Fatalf("app.Test failed: %v", err)
	}
	if resp.StatusCode != fiber.StatusServiceUnavailable {
		t.Fatalf("expected 503, got %d", resp.StatusCode)
	}
}
