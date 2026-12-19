package competitions

import (
	"context"
	"os"
	"testing"
	"time"

	"github.com/ExoQuest/exoquest-competition-backend-go/internal/database"
	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
)

func connectTestCompetitionDB(t *testing.T) *pgxpool.Pool {
	t.Helper()
	if os.Getenv("COMPETITION_DATABASE_URL") == "" {
		_ = os.Setenv("COMPETITION_DATABASE_URL", "postgresql://exoquest_comp_admin:comp_secret_password@127.0.0.1:5433/exoquest_competition?sslmode=disable")
	}
	if database.CompPool != nil {
		database.ClosePostgres()
		database.CompPool = nil
	}
	if err := database.ConnectPostgres(); err != nil {
		t.Fatalf("connect test database: %v", err)
	}
	t.Cleanup(func() {
		database.ClosePostgres()
		database.CompPool = nil
	})
	return database.CompPool
}

func createTestCompetition(t *testing.T, pool *pgxpool.Pool, status, token string) (string, string) {
	t.Helper()
	id := uuid.NewString()
	slug := "test-" + uuid.NewString()[:8]
	domain := slug + ".example.test"
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	var tokenArg any
	if token != "" {
		tokenArg = token
	}
	var expiresArg any
	if token != "" {
		expiresArg = time.Now().UTC().Add(time.Hour)
	}
	_, err := pool.Exec(ctx, `
		INSERT INTO competition.competitions (
			id, title, slug, primary_domain, starts_at, ends_at, status,
			email_verified, email_verification_token, token_expires_at, participation_mode
		) VALUES ($1, $2, $3, $4, NOW() + interval '1 day', NOW() + interval '2 days', $5,
			false, $6, $7, 'team')
	`, id, "Test "+slug, slug, domain, status, tokenArg, expiresArg)
	if err != nil {
		t.Fatalf("create test competition: %v", err)
	}
	t.Cleanup(func() {
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		_, _ = pool.Exec(ctx, `DELETE FROM competition.competitions WHERE id = $1::uuid`, id)
	})
	return id, slug
}

func newPublicTestApp() *fiber.App {
	return fiber.New()
}
