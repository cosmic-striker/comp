package postgres_test

import (
	"context"
	"fmt"
	"os"
	"testing"
	"time"

	"github.com/ExoQuest/exoquest-competition-backend-go/internal/database"
	"github.com/ExoQuest/exoquest-competition-backend-go/internal/repository/postgres"
	"github.com/google/uuid"
)

func TestParticipantRepository(t *testing.T) {
	if os.Getenv("COMPETITION_DATABASE_URL") == "" {
		os.Setenv("COMPETITION_DATABASE_URL", "postgresql://exoquest_comp_admin:comp_secret_password@127.0.0.1:5433/exoquest_competition?sslmode=disable")
	}

	if err := database.ConnectPostgres(); err != nil {
		t.Fatalf("Failed to connect to database: %v", err)
	}
	defer database.ClosePostgres()

	repo := postgres.NewParticipantRepository()
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	testSuffix := uuid.NewString()[:8]
	email := fmt.Sprintf("testuser_%s@exoquest.dev", testSuffix)
	username := fmt.Sprintf("tester_%s", testSuffix)
	password := "SecretPass123!Secure"

	// 1. Check existence before registration
	emailExists, userExists, err := repo.CheckUniqueness(ctx, email, username)
	if err != nil {
		t.Fatalf("CheckUniqueness failed: %v", err)
	}
	if emailExists || userExists {
		t.Fatalf("Unexpected user/email existence: emailExists=%v, userExists=%v", emailExists, userExists)
	}

	// 2. Register Standalone Participant
	partID, identID, rawToken, err := repo.RegisterStandalone(ctx, "Test Participant", username, email, password, "US", "ExoQuest Academy", false)
	if err != nil {
		t.Fatalf("RegisterStandalone failed: %v", err)
	}
	if partID == "" || identID == "" || rawToken == "" {
		t.Fatalf("Invalid registration returns: partID=%s, identID=%s, rawToken=%s", partID, identID, rawToken)
	}

	// 3. Verify Email Token
	err = repo.VerifyEmail(ctx, rawToken)
	if err != nil {
		t.Fatalf("VerifyEmail failed: %v", err)
	}

	// 4. Login Standalone Participant
	ident, prof, err := repo.Login(ctx, email, password)
	if err != nil {
		t.Fatalf("Login failed: %v", err)
	}
	if ident.ID != identID {
		t.Errorf("Expected ident ID %s, got %s", identID, ident.ID)
	}
	if prof.ID != partID {
		t.Errorf("Expected part ID %s, got %s", partID, prof.ID)
	}

	// 5. Cleanup test data
	_, _ = database.CompPool.Exec(ctx, `DELETE FROM competition.participant_email_verifications WHERE email = $1;`, email)
	_, _ = database.CompPool.Exec(ctx, `DELETE FROM competition.participant_identities WHERE id = $1;`, identID)
	_, _ = database.CompPool.Exec(ctx, `DELETE FROM competition.participants WHERE id = $1;`, partID)
}
