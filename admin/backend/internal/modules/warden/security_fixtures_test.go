package warden

import (
	"context"
	"os"
	"testing"
	"time"

	"github.com/ExoQuest/exoquest-competition-config-backend-go/internal/config"
	"github.com/ExoQuest/exoquest-competition-config-backend-go/internal/database"
	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
)

const adminTestSecret = "01234567890123456789012345678901"

func connectAdminTestDB(t *testing.T) *pgxpool.Pool {
	t.Helper()
	if os.Getenv("COMPETITION_DATABASE_URL") == "" {
		_ = os.Setenv("COMPETITION_DATABASE_URL", "postgresql://exoquest_comp_admin:comp_secret_password@127.0.0.1:5433/exoquest_competition?sslmode=disable")
	}
	if os.Getenv("JWT_SECRET") == "" {
		_ = os.Setenv("JWT_SECRET", adminTestSecret)
	}
	if os.Getenv("JWT_REFRESH_SECRET") == "" {
		_ = os.Setenv("JWT_REFRESH_SECRET", adminTestSecret)
	}
	cfg := config.LoadConfig()
	cfg.JWTSecret = adminTestSecret
	cfg.JWTRefreshSecret = adminTestSecret
	config.AppConfig = cfg
	if database.CompPool != nil {
		database.ClosePostgres()
		database.CompPool = nil
	}
	pool, err := database.ConnectPostgres(cfg)
	if err != nil {
		t.Fatalf("connect admin test database: %v", err)
	}
	t.Cleanup(func() {
		database.ClosePostgres()
		database.CompPool = nil
	})
	return pool
}

func createAdminTestCompetition(t *testing.T, pool *pgxpool.Pool, status, token string) (string, string) {
	t.Helper()
	id := uuid.NewString()
	slug := "admin-test-" + uuid.NewString()[:8]
	var tokenArg any
	if token != "" {
		tokenArg = token
	}
	var expiresArg any
	if token != "" {
		expiresArg = time.Now().UTC().Add(time.Hour)
	}
	_, err := pool.Exec(context.Background(), `
		INSERT INTO competition.competitions (
			id, title, slug, primary_domain, starts_at, ends_at, status, plan,
			email_verified, email_verification_token, token_expires_at, participation_mode
		) VALUES ($1, $2, $3, $4, NOW() + interval '1 day', NOW() + interval '2 days', $5, 'pro',
			false, $6, $7, 'team')
	`, id, "Admin Test "+slug, slug, slug+".example.test", status, tokenArg, expiresArg)
	if err != nil {
		t.Fatalf("create admin test competition: %v", err)
	}
	t.Cleanup(func() {
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		_, _ = pool.Exec(ctx, `DELETE FROM competition.competitions WHERE id = $1::uuid`, id)
	})
	return id, slug
}

func newAdminTestApp() *fiber.App {
	return fiber.New()
}
