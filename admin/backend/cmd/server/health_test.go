package main

import (
	"context"
	"encoding/json"
	"io"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/ExoQuest/exoquest-competition-config-backend-go/internal/config"
	"github.com/ExoQuest/exoquest-competition-config-backend-go/internal/database"
	"github.com/gofiber/fiber/v2"
)

func TestHealthEndpointConnected(t *testing.T) {
	cfg := config.LoadConfig()
	_, err := database.ConnectPostgres(cfg)
	if err != nil {
		t.Fatalf("Failed to connect to PostgreSQL: %v", err)
	}
	defer database.ClosePostgres()

	app := fiber.New()
	app.Get("/health", func(c *fiber.Ctx) error {
		dbStatus := "disconnected"
		if database.CompPool != nil {
			ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
			defer cancel()
			if err := database.CompPool.Ping(ctx); err == nil {
				dbStatus = "connected"
			}
		}

		return c.Status(fiber.StatusOK).JSON(fiber.Map{
			"status":   "ok",
			"database": dbStatus,
		})
	})

	req := httptest.NewRequest("GET", "/health", nil)
	resp, err := app.Test(req)
	if err != nil {
		t.Fatalf("Health check request failed: %v", err)
	}

	if resp.StatusCode != fiber.StatusOK {
		t.Fatalf("Expected status 200, got %d", resp.StatusCode)
	}

	body, _ := io.ReadAll(resp.Body)
	var result map[string]any
	if err := json.Unmarshal(body, &result); err != nil {
		t.Fatalf("Failed to parse health response: %v", err)
	}

	if result["database"] != "connected" {
		t.Fatalf("Expected database status 'connected', got %v", result["database"])
	}

	t.Logf("Health check passed: %s", string(body))
}
