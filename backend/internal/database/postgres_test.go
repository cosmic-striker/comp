package database_test

import (
	"context"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/ExoQuest/exoquest-competition-backend-go/internal/database"
)

func TestPostgresConnection(t *testing.T) {
	// Set connection URL explicitly to local port 5433 if not already set
	if os.Getenv("COMPETITION_DATABASE_URL") == "" {
		os.Setenv("COMPETITION_DATABASE_URL", "postgresql://exoquest_comp_admin:comp_secret_password@127.0.0.1:5433/exoquest_competition?sslmode=disable")
	}

	err := database.ConnectPostgres()
	if err != nil {
		t.Fatalf("ConnectPostgres() failed: %v", err)
	}
	defer database.ClosePostgres()

	if database.CompPool == nil {
		t.Fatal("database.CompPool is nil after successful ConnectPostgres()")
	}

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	// 1. Verify Ping
	if err := database.CompPool.Ping(ctx); err != nil {
		t.Fatalf("CompPool.Ping() failed: %v", err)
	}

	// 2. Verify search_path contains 'competition'
	var searchPath string
	err = database.CompPool.QueryRow(ctx, "SHOW search_path;").Scan(&searchPath)
	if err != nil {
		t.Fatalf("Failed to query search_path: %v", err)
	}
	if !strings.Contains(searchPath, "competition") {
		t.Errorf("Expected search_path to contain 'competition', got: %s", searchPath)
	}

	// 3. Verify query on competition.competitions
	var compCount int
	err = database.CompPool.QueryRow(ctx, "SELECT count(*) FROM competitions;").Scan(&compCount)
	if err != nil {
		t.Fatalf("Failed to query competitions table with search_path: %v", err)
	}
	if compCount < 1 {
		t.Errorf("Expected at least 1 competition seeded, got: %d", compCount)
	}

	// 4. Verify query on competition.organizer_credentials
	var orgCount int
	err = database.CompPool.QueryRow(ctx, "SELECT count(*) FROM organizer_credentials;").Scan(&orgCount)
	if err != nil {
		t.Fatalf("Failed to query organizer_credentials table with search_path: %v", err)
	}
	if orgCount < 1 {
		t.Errorf("Expected at least 1 organizer credential seeded, got: %d", orgCount)
	}
}
