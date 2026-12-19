package database_test

import (
	"context"
	"testing"
	"time"

	"github.com/ExoQuest/exoquest-competition-config-backend-go/internal/config"
	"github.com/ExoQuest/exoquest-competition-config-backend-go/internal/database"
)

func TestPostgresConnectionAndPing(t *testing.T) {
	cfg := config.LoadConfig()
	pool, err := database.ConnectPostgres(cfg)
	if err != nil {
		t.Fatalf("Failed to connect to PostgreSQL: %v", err)
	}
	defer database.ClosePostgres()

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	if err := pool.Ping(ctx); err != nil {
		t.Fatalf("Failed to ping PostgreSQL database: %v", err)
	}

	var compCount int
	err = pool.QueryRow(ctx, "SELECT COUNT(*) FROM competition.competitions;").Scan(&compCount)
	if err != nil {
		t.Fatalf("Failed to query competition.competitions: %v", err)
	}

	t.Logf("PostgreSQL connection verified successfully. Active competition count: %d", compCount)
}
