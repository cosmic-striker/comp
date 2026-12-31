package competitions

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
)

type participantFixture struct {
	participantID string
	identityID    string
	regID         string
	username      string
}

func insertTestParticipant(t *testing.T, pool *pgxpool.Pool, compID string, register bool) participantFixture {
	t.Helper()
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	f := participantFixture{
		participantID: uuid.NewString(),
		identityID:    uuid.NewString(),
		regID:         uuid.NewString(),
		username:      "participant-" + uuid.NewString()[:8],
	}
	if _, err := pool.Exec(ctx, `INSERT INTO competition.participants (id, full_name, display_name, country_code) VALUES ($1::uuid, $2, $2, 'US')`, f.participantID, f.username); err != nil {
		t.Fatalf("insert participant: %v", err)
	}
	if _, err := pool.Exec(ctx, `INSERT INTO competition.participant_identities (id, participant_id, identity_type, username, email, status) VALUES ($1::uuid, $2::uuid, 'standalone', $3, $4, 'active')`, f.identityID, f.participantID, f.username, f.username+"@example.test"); err != nil {
		t.Fatalf("insert identity: %v", err)
	}
	if register {
		if _, err := pool.Exec(ctx, `INSERT INTO competition.registrations (id, competition_id, participant_id, registration_type, status) VALUES ($1::uuid, $2::uuid, $3::uuid, 'individual', 'confirmed')`, f.regID, compID, f.participantID); err != nil {
			t.Fatalf("insert registration: %v", err)
		}
	}
	t.Cleanup(func() {
		cleanupCtx, cleanupCancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cleanupCancel()
		_, _ = pool.Exec(cleanupCtx, `DELETE FROM competition.participant_identities WHERE id = $1::uuid`, f.identityID)
		_, _ = pool.Exec(cleanupCtx, `DELETE FROM competition.participants WHERE id = $1::uuid`, f.participantID)
	})
	return f
}

func insertVisibilityFixture(t *testing.T, pool *pgxpool.Pool) (compID string, owner participantFixture, viewer participantFixture, challengeID string, secretHash string) {
	t.Helper()
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	compID, _ = createTestCompetition(t, pool, "active", "")
	if _, err := pool.Exec(ctx, `UPDATE competition.competitions SET approval_status = 'approved', status = 'active', starts_at = NOW() - interval '1 hour', ends_at = NOW() + interval '1 day' WHERE id = $1::uuid`, compID); err != nil {
		t.Fatalf("activate competition: %v", err)
	}
	owner = insertTestParticipant(t, pool, compID, true)
	viewer = insertTestParticipant(t, pool, compID, true)
	secretHash = "JOIN_CODE_HASH_SECRET_DO_NOT_LEAK_" + uuid.NewString()[:8]
	teamID := uuid.NewString()
	if _, err := pool.Exec(ctx, `INSERT INTO competition.teams (id, competition_id, team_name, slug, join_code_hash, created_by_registration_id, status) VALUES ($1::uuid, $2::uuid, 'vish', $3, $4, $5::uuid, 'active')`, teamID, compID, "vish-"+uuid.NewString()[:8], secretHash, owner.regID); err != nil {
		t.Fatalf("insert team: %v", err)
	}
	if _, err := pool.Exec(ctx, `INSERT INTO competition.team_members (team_id, registration_id, role) VALUES ($1::uuid, $2::uuid, 'captain')`, teamID, owner.regID); err != nil {
		t.Fatalf("insert team member: %v", err)
	}
	challengeID = uuid.NewString()
	if _, err := pool.Exec(ctx, `INSERT INTO competition.challenges (id, competition_id, slug, title, category, status, display_order) VALUES ($1::uuid, $2::uuid, 'n-m-m', 'n m m m m', 'Misc', 'ACTIVE', 0)`, challengeID, compID); err != nil {
		t.Fatalf("insert challenge: %v", err)
	}
	if _, err := pool.Exec(ctx, `INSERT INTO competition.challenge_versions (challenge_id, version_number, description_markdown, difficulty, base_points) VALUES ($1::uuid, 1, 'active challenge', 'EASY', 100)`, challengeID); err != nil {
		t.Fatalf("insert challenge version: %v", err)
	}
	return compID, owner, viewer, challengeID, secretHash
}

func newParticipantVisibilityApp(userID, username, role string) *fiber.App {
	app := fiber.New()
	app.Use(func(c *fiber.Ctx) error {
		if userID != "" {
			c.Locals("userId", userID)
			c.Locals("username", username)
			c.Locals("role", role)
			c.Locals("userRole", role)
		}
		return c.Next()
	})
	app.Get("/api/competitions/:id", GetCompetitionByID)
	app.Get("/api/competitions/:id/teams", GetCompetitionTeams)
	return app
}

func doVisibilityRequest(t *testing.T, app *fiber.App, path string) (int, string) {
	t.Helper()
	resp, err := app.Test(httptest.NewRequest(http.MethodGet, path, nil))
	if err != nil {
		t.Fatalf("request %s: %v", path, err)
	}
	defer resp.Body.Close()
	b, _ := io.ReadAll(resp.Body)
	return resp.StatusCode, string(b)
}

func TestRegisteredIndividualNoTeamGetsSanitizedTeamsAndActiveChallenge(t *testing.T) {
	pool := connectTestCompetitionDB(t)
	compID, _, viewer, challengeID, secretHash := insertVisibilityFixture(t, pool)
	app := newParticipantVisibilityApp(viewer.participantID, viewer.username, "user")

	status, body := doVisibilityRequest(t, app, "/api/competitions/"+compID+"/teams")
	if status != http.StatusOK {
		t.Fatalf("teams status=%d body=%s", status, body)
	}
	var teamResp struct {
		Teams []struct {
			ID          string `json:"id"`
			TeamID      string `json:"teamId"`
			Name        string `json:"name"`
			TeamName    string `json:"teamName"`
			Status      string `json:"status"`
			MemberCount int    `json:"memberCount"`
		} `json:"teams"`
	}
	if err := json.Unmarshal([]byte(body), &teamResp); err != nil {
		t.Fatalf("decode teams: %v", err)
	}
	if len(teamResp.Teams) != 1 || teamResp.Teams[0].Name != "vish" || teamResp.Teams[0].TeamName != "vish" || teamResp.Teams[0].Status != "active" || teamResp.Teams[0].MemberCount != 1 {
		t.Fatalf("unexpected team list: %s", body)
	}
	lowerBody := strings.ToLower(body)
	for _, forbidden := range []string{"password", "join_code_hash", "joincodehash", strings.ToLower(secretHash)} {
		if strings.Contains(lowerBody, forbidden) {
			t.Fatalf("team list leaked forbidden field/value %q: %s", forbidden, body)
		}
	}

	status, body = doVisibilityRequest(t, app, "/api/competitions/"+compID)
	if status != http.StatusOK {
		t.Fatalf("competition status=%d body=%s", status, body)
	}
	var compResp struct {
		Challenges      []map[string]any `json:"challenges"`
		RegisteredUsers []map[string]any `json:"registeredUsers"`
	}
	if err := json.Unmarshal([]byte(body), &compResp); err != nil {
		t.Fatalf("decode competition: %v", err)
	}
	foundChallenge := false
	for _, ch := range compResp.Challenges {
		if ch["id"] == challengeID && ch["title"] == "n m m m m" {
			foundChallenge = true
		}
	}
	if !foundChallenge {
		t.Fatalf("active challenge missing for registered individual: %s", body)
	}
	if len(compResp.RegisteredUsers) < 2 {
		t.Fatalf("registeredUsers missing for registered participant: %s", body)
	}
}

func TestUnregisteredUserCannotReceiveTeamsOrChallenges(t *testing.T) {
	pool := connectTestCompetitionDB(t)
	compID, _, _, _, _ := insertVisibilityFixture(t, pool)
	unregistered := insertTestParticipant(t, pool, compID, false)
	app := newParticipantVisibilityApp(unregistered.participantID, unregistered.username, "user")

	status, body := doVisibilityRequest(t, app, "/api/competitions/"+compID+"/teams")
	if status != http.StatusForbidden {
		t.Fatalf("unregistered teams status=%d body=%s", status, body)
	}
	status, body = doVisibilityRequest(t, app, "/api/competitions/"+compID)
	if status != http.StatusOK {
		t.Fatalf("unregistered competition status=%d body=%s", status, body)
	}
	var compResp struct {
		Challenges      []map[string]any `json:"challenges"`
		RegisteredTeams []map[string]any `json:"registeredTeams"`
	}
	if err := json.Unmarshal([]byte(body), &compResp); err != nil {
		t.Fatalf("decode competition: %v", err)
	}
	if len(compResp.Challenges) != 0 || len(compResp.RegisteredTeams) != 0 {
		t.Fatalf("unregistered user received protected data: %s", body)
	}

	anonymous := newParticipantVisibilityApp("", "", "")
	status, _ = doVisibilityRequest(t, anonymous, "/api/competitions/"+compID+"/teams")
	if status != http.StatusUnauthorized {
		t.Fatalf("anonymous teams status=%d", status)
	}
	status, body = doVisibilityRequest(t, anonymous, "/api/competitions/"+compID)
	if status != http.StatusOK {
		t.Fatalf("anonymous competition status=%d body=%s", status, body)
	}
	if err := json.Unmarshal([]byte(body), &compResp); err != nil {
		t.Fatalf("decode anonymous competition: %v", err)
	}
	if len(compResp.Challenges) != 0 {
		t.Fatalf("anonymous user received challenges: %s", body)
	}
}

func TestWaveReleaseFiltersOnlyUnreleasedAssignedChallenges(t *testing.T) {
	pool := connectTestCompetitionDB(t)
	compID, _, viewer, challengeID, _ := insertVisibilityFixture(t, pool)
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	waveID := uuid.NewString()
	if _, err := pool.Exec(ctx, `INSERT INTO competition.waves (id, competition_id, wave_number, title, release_at, is_published) VALUES ($1::uuid, $2::uuid, 1, 'Future wave', NOW() + interval '1 day', FALSE)`, waveID, compID); err != nil {
		t.Fatalf("insert wave: %v", err)
	}
	if _, err := pool.Exec(ctx, `INSERT INTO competition.wave_challenges (wave_id, challenge_id) VALUES ($1::uuid, $2::uuid)`, waveID, challengeID); err != nil {
		t.Fatalf("link challenge to wave: %v", err)
	}
	app := newParticipantVisibilityApp(viewer.participantID, viewer.username, "user")

	_, body := doVisibilityRequest(t, app, "/api/competitions/"+compID)
	var compResp struct {
		Challenges []map[string]any `json:"challenges"`
	}
	if err := json.Unmarshal([]byte(body), &compResp); err != nil {
		t.Fatalf("decode unreleased: %v", err)
	}
	if len(compResp.Challenges) != 0 {
		t.Fatalf("unreleased wave challenge should be hidden: %s", body)
	}
	if _, err := pool.Exec(ctx, `UPDATE competition.waves SET is_published = TRUE WHERE id = $1::uuid`, waveID); err != nil {
		t.Fatalf("publish wave: %v", err)
	}
	_, body = doVisibilityRequest(t, app, "/api/competitions/"+compID)
	if err := json.Unmarshal([]byte(body), &compResp); err != nil {
		t.Fatalf("decode released: %v", err)
	}
	if len(compResp.Challenges) != 1 || compResp.Challenges[0]["id"] != challengeID {
		t.Fatalf("released wave challenge should be visible: %s", body)
	}
}
