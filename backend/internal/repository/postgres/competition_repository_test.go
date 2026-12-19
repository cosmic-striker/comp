package postgres_test

import (
	"context"
	"os"
	"testing"
	"time"

	"github.com/ExoQuest/exoquest-competition-backend-go/internal/database"
	"github.com/ExoQuest/exoquest-competition-backend-go/internal/repository/postgres"
)

func TestCompetitionRepository(t *testing.T) {
	if os.Getenv("COMPETITION_DATABASE_URL") == "" {
		os.Setenv("COMPETITION_DATABASE_URL", "postgresql://exoquest_comp_admin:comp_secret_password@127.0.0.1:5433/exoquest_competition?sslmode=disable")
	}

	if err := database.ConnectPostgres(); err != nil {
		t.Fatalf("Failed to connect to database: %v", err)
	}
	defer database.ClosePostgres()

	repo := postgres.NewCompetitionRepository()
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	// 1. Test GetCompetitions
	comps, err := repo.GetCompetitions(ctx, 10)
	if err != nil {
		t.Fatalf("GetCompetitions failed: %v", err)
	}
	if len(comps) == 0 {
		t.Fatal("Expected at least 1 competition, got 0")
	}

	targetComp := comps[0]

	// 2. Test GetCompetitionByID with UUID and Slug
	compByID, err := repo.GetCompetitionByID(ctx, targetComp.ID)
	if err != nil {
		t.Fatalf("GetCompetitionByID by UUID failed: %v", err)
	}
	if compByID.ID != targetComp.ID {
		t.Errorf("Expected comp ID %s, got %s", targetComp.ID, compByID.ID)
	}

	compBySlug, err := repo.GetCompetitionByID(ctx, targetComp.Slug)
	if err != nil {
		t.Fatalf("GetCompetitionByID by Slug failed: %v", err)
	}
	if compBySlug.Slug != targetComp.Slug {
		t.Errorf("Expected comp Slug %s, got %s", targetComp.Slug, compBySlug.Slug)
	}

	// 3. Test GetCompetitionParticipants
	users, teams, err := repo.GetCompetitionParticipants(ctx, targetComp.ID)
	if err != nil {
		t.Fatalf("GetCompetitionParticipants failed: %v", err)
	}
	t.Logf("Found %d participants and %d teams for comp %s", len(users), len(teams), targetComp.Slug)

	// 4. Test ComputeScoreboard
	scores, solves, err := repo.ComputeScoreboard(ctx, targetComp.ID)
	if err != nil {
		t.Fatalf("ComputeScoreboard failed: %v", err)
	}
	t.Logf("Scoreboard: %d ranked entries, %d solves", len(scores), len(solves))
}
