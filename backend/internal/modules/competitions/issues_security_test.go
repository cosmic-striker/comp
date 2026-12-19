package competitions

import (
	"context"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/ExoQuest/exoquest-competition-backend-go/internal/config"
	"github.com/ExoQuest/exoquest-competition-backend-go/internal/middleware"
	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
)

func insertTestIssue(t *testing.T, pool *pgxpool.Pool, compID string) string {
	t.Helper()
	id := uuid.NewString()
	_, err := pool.Exec(context.Background(), `
		INSERT INTO competition.issues (id, competition_id, reported_by, role, title, description, category, severity, status)
		VALUES ($1, $2::uuid, 'tester', 'warden', 'Test issue', 'Test description', 'other', 'medium', 'open')
	`, id, compID)
	if err != nil {
		t.Fatalf("insert issue: %v", err)
	}
	return id
}

func patchIssueStatus(app *fiber.App, compID, issueID, token string) int {
	body := strings.NewReader(`{"status":"resolved","resolution":"fixed"}`)
	req := httptest.NewRequest("PATCH", "/api/competitions/"+compID+"/issues/"+issueID, body)
	req.Header.Set("Content-Type", "application/json")
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	resp, err := app.Test(req)
	if err != nil {
		panic(err)
	}
	defer resp.Body.Close()
	return resp.StatusCode
}

func issueStatus(t *testing.T, pool *pgxpool.Pool, issueID string) string {
	t.Helper()
	var status string
	if err := pool.QueryRow(context.Background(), `SELECT status FROM competition.issues WHERE id = $1::uuid`, issueID).Scan(&status); err != nil {
		t.Fatalf("read issue status: %v", err)
	}
	return status
}

func TestUpdateCompetitionIssueRequiresStaffAccessAndScopesToCompetition(t *testing.T) {
	pool := connectTestCompetitionDB(t)
	secret := "01234567890123456789012345678901"
	config.AppConfig = &config.Config{JWTSecret: secret, JWTRefreshSecret: secret}

	compA, slugA := createTestCompetition(t, pool, "live", "")
	compB, slugB := createTestCompetition(t, pool, "live", "")
	issueA := insertTestIssue(t, pool, compA)
	issueB := insertTestIssue(t, pool, compB)

	app := fiber.New()
	app.Patch("/api/competitions/:id/issues/:issueId", middleware.AuthRequired, UpdateCompetitionIssue)

	if status := patchIssueStatus(app, compA, issueA, ""); status != http.StatusUnauthorized {
		t.Fatalf("unauthenticated issue patch: got %d want 401", status)
	}

	userToken, err := middleware.GenerateAccessToken(uuid.NewString(), "player", "user", "player@example.test")
	if err != nil {
		t.Fatalf("generate user token: %v", err)
	}
	if status := patchIssueStatus(app, compA, issueA, userToken); status != http.StatusForbidden {
		t.Fatalf("non-staff issue patch: got %d want 403", status)
	}

	wrongScopeToken, err := middleware.GenerateOrganizerAccessToken(uuid.NewString(), "warden", "warden", "warden@example.test", compB)
	if err != nil {
		t.Fatalf("generate wrong-scope token: %v", err)
	}
	if status := patchIssueStatus(app, compA, issueA, wrongScopeToken); status != http.StatusForbidden {
		t.Fatalf("wrong-competition token issue patch: got %d want 403", status)
	}
	if got := issueStatus(t, pool, issueA); got != "open" {
		t.Fatalf("unauthorized request modified issue: status=%q", got)
	}

	credID := uuid.NewString()
	credEmail := "organizer-" + uuid.NewString()[:8] + "@example.test"
	if _, err := pool.Exec(context.Background(), `
		INSERT INTO competition.organizer_credentials (id, competition_id, username, email, password_hash, role, status)
		VALUES ($1, $2::uuid, $3, $4, 'hash', 'organizer', 'active')
	`, credID, compA, "org-"+uuid.NewString()[:8], credEmail); err != nil {
		t.Fatalf("insert active credential: %v", err)
	}
	credToken, err := middleware.GenerateOrganizerAccessToken(credID, "organizer", "organizer", credEmail, "")
	if err != nil {
		t.Fatalf("generate credential token: %v", err)
	}
	if status := patchIssueStatus(app, compA, issueA, credToken); status != http.StatusOK {
		t.Fatalf("active organizer credential issue patch: got %d want 200", status)
	}
	if got := issueStatus(t, pool, issueA); got != "resolved" {
		t.Fatalf("issue not updated: status=%q", got)
	}

	staffID := uuid.NewString()
	staffUsername := "warden-" + uuid.NewString()[:8]
	if _, err := pool.Exec(context.Background(), `
		INSERT INTO competition.competition_staff (id, competition_id, core_user_id, role, status, username, email)
		VALUES ($1, $2::uuid, $3::uuid, 'warden', 'active', $4, $5)
	`, staffID, compA, uuid.NewString(), staffUsername, staffUsername+"@example.test"); err != nil {
		t.Fatalf("insert active staff: %v", err)
	}
	staffToken, err := middleware.GenerateOrganizerAccessToken(staffID, staffUsername, "warden", staffUsername+"@example.test", "")
	if err != nil {
		t.Fatalf("generate staff token: %v", err)
	}
	// Ensure the scoped update succeeds for an active staff member.
	if _, err := pool.Exec(context.Background(), `UPDATE competition.issues SET status = 'investigating' WHERE id = $1::uuid`, issueA); err != nil {
		t.Fatalf("reset issue status: %v", err)
	}
	if status := patchIssueStatus(app, compA, issueA, staffToken); status != http.StatusOK {
		t.Fatalf("active warden issue patch: got %d want 200", status)
	}

	// A staff token for competition A cannot update an issue belonging to competition B,
	// even when the path names competition A.
	crossScopeToken, err := middleware.GenerateOrganizerAccessToken(staffID, staffUsername, "warden", staffUsername+"@example.test", slugA)
	if err != nil {
		t.Fatalf("generate cross-scope token: %v", err)
	}
	if status := patchIssueStatus(app, compA, issueB, crossScopeToken); status != http.StatusNotFound {
		t.Fatalf("cross-competition issue update: got %d want 404", status)
	}
	if got := issueStatus(t, pool, issueB); got != "open" {
		t.Fatalf("cross-competition update modified issue B: status=%q", got)
	}

	// Removed staff and wrong-scope tokens must not gain access to B.
	_, _ = pool.Exec(context.Background(), `UPDATE competition.competition_staff SET status = 'removed' WHERE id = $1::uuid`, staffID)
	if status := patchIssueStatus(app, compA, issueA, staffToken); status != http.StatusForbidden {
		t.Fatalf("removed staff issue patch: got %d want 403", status)
	}
	_ = slugB
}

func TestStaleScopedTokensDeniedOnIssues(t *testing.T) {
	pool := connectTestCompetitionDB(t)
	secret := "01234567890123456789012345678901"
	config.AppConfig = &config.Config{JWTSecret: secret, JWTRefreshSecret: secret}
	compID, slug := createTestCompetition(t, pool, "live", "")
	issueID := insertTestIssue(t, pool, compID)

	app := fiber.New()
	app.Patch("/api/competitions/:id/issues/:issueId", middleware.AuthRequired, UpdateCompetitionIssue)

	staffID := uuid.NewString()
	staffUsername := "scoped-staff-" + uuid.NewString()[:8]
	staffEmail := staffUsername + "@example.test"
	if _, err := pool.Exec(context.Background(), `
		INSERT INTO competition.competition_staff (id, competition_id, core_user_id, role, status, username, email)
		VALUES ($1, $2::uuid, $3::uuid, 'warden', 'active', $4, $5)
	`, staffID, compID, uuid.NewString(), staffUsername, staffEmail); err != nil {
		t.Fatalf("insert staff: %v", err)
	}
	staffToken, err := middleware.GenerateOrganizerAccessToken(staffID, staffUsername, "warden", staffEmail, slug)
	if err != nil {
		t.Fatalf("generate scoped staff token: %v", err)
	}
	if _, err := pool.Exec(context.Background(), `UPDATE competition.issues SET status = 'open' WHERE id = $1::uuid`, issueID); err != nil {
		t.Fatalf("reset issue: %v", err)
	}
	if status := patchIssueStatus(app, compID, issueID, staffToken); status != http.StatusOK {
		t.Fatalf("active scoped staff token: got %d want 200", status)
	}
	if _, err := pool.Exec(context.Background(), `UPDATE competition.competition_staff SET status = 'removed' WHERE id = $1::uuid`, staffID); err != nil {
		t.Fatalf("remove staff: %v", err)
	}
	if _, err := pool.Exec(context.Background(), `UPDATE competition.issues SET status = 'open' WHERE id = $1::uuid`, issueID); err != nil {
		t.Fatalf("reset issue after staff: %v", err)
	}
	if status := patchIssueStatus(app, compID, issueID, staffToken); status != http.StatusForbidden {
		t.Fatalf("removed staff scoped token: got %d want 403", status)
	}
	if got := issueStatus(t, pool, issueID); got != "open" {
		t.Fatalf("removed staff token modified issue: %q", got)
	}

	credID := uuid.NewString()
	credEmail := "scoped-cred-" + uuid.NewString()[:8] + "@example.test"
	if _, err := pool.Exec(context.Background(), `
		INSERT INTO competition.organizer_credentials (id, competition_id, username, email, password_hash, role, status)
		VALUES ($1, $2::uuid, $3, $4, 'hash', 'organizer', 'active')
	`, credID, compID, "scoped-cred-"+credID[:8], credEmail); err != nil {
		t.Fatalf("insert credential: %v", err)
	}
	credToken, err := middleware.GenerateOrganizerAccessToken(credID, "scoped-cred", "organizer", credEmail, compID)
	if err != nil {
		t.Fatalf("generate scoped credential token: %v", err)
	}
	if status := patchIssueStatus(app, compID, issueID, credToken); status != http.StatusOK {
		t.Fatalf("active scoped organizer token: got %d want 200", status)
	}
	if _, err := pool.Exec(context.Background(), `UPDATE competition.organizer_credentials SET status = 'suspended' WHERE id = $1::uuid`, credID); err != nil {
		t.Fatalf("suspend credential: %v", err)
	}
	if _, err := pool.Exec(context.Background(), `UPDATE competition.issues SET status = 'open' WHERE id = $1::uuid`, issueID); err != nil {
		t.Fatalf("reset issue after credential: %v", err)
	}
	if status := patchIssueStatus(app, compID, issueID, credToken); status != http.StatusForbidden {
		t.Fatalf("suspended organizer scoped token: got %d want 403", status)
	}
	if got := issueStatus(t, pool, issueID); got != "open" {
		t.Fatalf("suspended organizer token modified issue: %q", got)
	}
}

func TestIssueRoutesRequireAuthStaffScopeAndAuthenticatedReporters(t *testing.T) {
	pool := connectTestCompetitionDB(t)
	secret := "01234567890123456789012345678901"
	config.AppConfig = &config.Config{JWTSecret: secret, JWTRefreshSecret: secret}
	compA, _ := createTestCompetition(t, pool, "live", "")
	compB, _ := createTestCompetition(t, pool, "live", "")

	authApp := fiber.New()
	authApp.Post("/api/competitions/:id/issues", middleware.AuthRequired, ReportIssue)
	authApp.Get("/api/competitions/:id/issues", middleware.AuthRequired, GetCompetitionIssues)
	noAuthApp := fiber.New()
	noAuthApp.Post("/api/competitions/:id/issues", ReportIssue)
	noAuthApp.Get("/api/competitions/:id/issues", GetCompetitionIssues)

	do := func(app *fiber.App, method, path, body, token string) (int, string) {
		var reader *strings.Reader
		if body == "" {
			reader = strings.NewReader("")
		} else {
			reader = strings.NewReader(body)
		}
		req := httptest.NewRequest(method, path, reader)
		req.Header.Set("Content-Type", "application/json")
		if token != "" {
			req.Header.Set("Authorization", "Bearer "+token)
		}
		resp, err := app.Test(req)
		if err != nil {
			t.Fatalf("issue request: %v", err)
		}
		defer resp.Body.Close()
		b, _ := io.ReadAll(resp.Body)
		return resp.StatusCode, string(b)
	}

	if status, body := do(noAuthApp, "GET", "/api/competitions/"+compA+"/issues", "", ""); status != http.StatusUnauthorized {
		t.Fatalf("anonymous issue list: got %d want 401 body=%s", status, body)
	}
	if status, body := do(noAuthApp, "POST", "/api/competitions/"+compA+"/issues", `{"title":"anon","description":"anon"}`, ""); status != http.StatusUnauthorized {
		t.Fatalf("anonymous issue report: got %d want 401 body=%s", status, body)
	}

	playerUsername := "player-" + uuid.NewString()[:8]
	playerToken, err := middleware.GenerateAccessToken(uuid.NewString(), playerUsername, "user", playerUsername+"@example.test")
	if err != nil {
		t.Fatalf("generate participant token: %v", err)
	}
	if status, body := do(authApp, "GET", "/api/competitions/"+compA+"/issues", "", playerToken); status != http.StatusForbidden {
		t.Fatalf("participant issue list: got %d want 403 body=%s", status, body)
	}

	reportBody := `{"title":"Spoof attempt","description":"details","category":"other","severity":"medium","reportedBy":"spoofed","reporter":"spoofed","username":"spoofed","role":"moderator","userRole":"moderator"}`
	status, body := do(authApp, "POST", "/api/competitions/"+compA+"/issues", reportBody, playerToken)
	if status != http.StatusCreated {
		t.Fatalf("participant issue report: got %d want 201 body=%s", status, body)
	}
	if strings.Contains(body, `"reportedBy"`) || strings.Contains(body, playerUsername) || strings.Contains(body, "spoofed") || strings.Contains(body, `"moderator"`) {
		t.Fatalf("participant issue response leaked reporter identity or spoofed role: %s", body)
	}
	var storedReportedBy, storedRole string
	if err := pool.QueryRow(context.Background(), `
		SELECT reported_by, role FROM competition.issues
		WHERE competition_id = $1::uuid AND title = 'Spoof attempt'
		ORDER BY created_at DESC LIMIT 1
	`, compA).Scan(&storedReportedBy, &storedRole); err != nil {
		t.Fatalf("read stored issue reporter: %v", err)
	}
	if storedReportedBy != playerUsername {
		t.Fatalf("issue reporter not authenticated user: got %q want %q", storedReportedBy, playerUsername)
	}
	if storedRole != "user" {
		t.Fatalf("issue reporter role not authenticated role: got %q want user", storedRole)
	}

	staffID := uuid.NewString()
	staffUsername := "issues-staff-" + staffID[:8]
	staffEmail := staffUsername + "@example.test"
	if _, err := pool.Exec(context.Background(), `
		INSERT INTO competition.competition_staff (id, competition_id, core_user_id, role, status, username, email)
		VALUES ($1, $2::uuid, $3::uuid, 'warden', 'active', $4, $5)
	`, staffID, compA, uuid.NewString(), staffUsername, staffEmail); err != nil {
		t.Fatalf("insert issue staff: %v", err)
	}
	staffToken, err := middleware.GenerateOrganizerAccessToken(staffID, staffUsername, "warden", staffEmail, compA)
	if err != nil {
		t.Fatalf("generate staff token: %v", err)
	}
	if status, body := do(authApp, "GET", "/api/competitions/"+compA+"/issues", "", staffToken); status != http.StatusOK {
		t.Fatalf("staff issue list: got %d want 200 body=%s", status, body)
	}
	staffB := uuid.NewString()
	usernameB := "issues-staff-b-" + staffB[:8]
	if _, err := pool.Exec(context.Background(), `
		INSERT INTO competition.competition_staff (id, competition_id, core_user_id, role, status, username, email)
		VALUES ($1, $2::uuid, $3::uuid, 'warden', 'active', $4, $5)
	`, staffB, compB, uuid.NewString(), usernameB, usernameB+"@example.test"); err != nil {
		t.Fatalf("insert other issue staff: %v", err)
	}
	staffBToken, err := middleware.GenerateOrganizerAccessToken(staffB, usernameB, "warden", usernameB+"@example.test", compB)
	if err != nil {
		t.Fatalf("generate other staff token: %v", err)
	}
	if status, body := do(authApp, "GET", "/api/competitions/"+compA+"/issues", "", staffBToken); status != http.StatusForbidden {
		t.Fatalf("foreign staff issue list: got %d want 403 body=%s", status, body)
	}
}
