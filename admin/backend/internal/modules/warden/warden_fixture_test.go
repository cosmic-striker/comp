package warden_test

import (
	"context"
	"testing"
	"time"

	"github.com/ExoQuest/exoquest-competition-config-backend-go/internal/database"
	"github.com/google/uuid"
)

const (
	wardenTestCompetitionSlug   = "onectf"
	wardenTestCompetitionDomain = "onectf.warden-test.invalid"
	wardenTestOrganizerUsername = "sakeen"
	wardenTestOrganizerEmail    = "sakeen@warden-test.invalid"
)

func seedWardenTestFixture(t *testing.T) {
	t.Helper()
	pool := database.CompPool
	if pool == nil {
		t.Fatal("database pool is not initialized")
	}

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	if _, err := pool.Exec(ctx, `
		DELETE FROM competition.competitions
		WHERE slug = $1 AND primary_domain = $2
	`, wardenTestCompetitionSlug, wardenTestCompetitionDomain); err != nil {
		t.Fatalf("clear stale warden test competition: %v", err)
	}
	if _, err := pool.Exec(ctx, `
		DELETE FROM competition.competition_staff
		WHERE lower(username) = lower($1) AND lower(email) = lower($2)
	`, wardenTestOrganizerUsername, wardenTestOrganizerEmail); err != nil {
		t.Fatalf("clear stale warden test organizer: %v", err)
	}

	competitionID := uuid.NewString()
	staffID := uuid.NewString()
	coreUserID := uuid.NewString()

	_, err := pool.Exec(ctx, `
		WITH comp AS (
			INSERT INTO competition.competitions (
				id, title, slug, primary_domain, starts_at, ends_at, status, plan, participation_mode
			) VALUES (
				$1, 'OneCTF 2026', $2, $3, NOW() + interval '1 day', NOW() + interval '2 days',
				'live', 'pro', 'team'
			)
			RETURNING id
		)
		INSERT INTO competition.competition_staff (
			id, competition_id, core_user_id, role, status, username, email
		)
		SELECT $4, comp.id, $5, 'organizer', 'active', $6, $7 FROM comp
	`, competitionID, wardenTestCompetitionSlug, wardenTestCompetitionDomain,
		staffID, coreUserID, wardenTestOrganizerUsername, wardenTestOrganizerEmail)
	if err != nil {
		t.Fatalf("seed warden test fixture: %v", err)
	}

	t.Cleanup(func() {
		cleanupCtx, cleanupCancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cleanupCancel()
		if _, err := pool.Exec(cleanupCtx, `DELETE FROM competition.competition_staff WHERE id = $1::uuid`, staffID); err != nil {
			t.Errorf("clean up warden test organizer: %v", err)
		}
		if _, err := pool.Exec(cleanupCtx, `DELETE FROM competition.competitions WHERE id = $1::uuid`, competitionID); err != nil {
			t.Errorf("clean up warden test competition: %v", err)
		}
	})
}
