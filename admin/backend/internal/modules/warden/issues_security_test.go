package warden

import (
	"context"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/ExoQuest/exoquest-competition-config-backend-go/internal/middleware"
	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
)

func insertAdminIssue(t *testing.T, pool *pgxpool.Pool, compID string) string {
	t.Helper()
	id := uuid.NewString()
	_, err := pool.Exec(context.Background(), `
		INSERT INTO competition.issues (id, competition_id, reported_by, role, title, description, category, severity, status)
		VALUES ($1, $2::uuid, 'tester', 'warden', 'Admin test issue', 'Admin test description', 'other', 'medium', 'open')
	`, id, compID)
	if err != nil {
		t.Fatalf("insert admin issue: %v", err)
	}
	return id
}

func patchAdminIssue(app *fiber.App, compID, issueID, token string) int {
	body := strings.NewReader(`{"status":"resolved","resolution":"fixed"}`)
	req := httptest.NewRequest("PATCH", "/api/warden/competitions/"+compID+"/issues/"+issueID, body)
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

func adminIssueStatus(t *testing.T, pool *pgxpool.Pool, issueID string) string {
	t.Helper()
	var status string
	if err := pool.QueryRow(context.Background(), `SELECT status FROM competition.issues WHERE id = $1::uuid`, issueID).Scan(&status); err != nil {
		t.Fatalf("read admin issue status: %v", err)
	}
	return status
}

func TestAdminUpdateCompetitionIssueRequiresAccessAndScopesUpdate(t *testing.T) {
	pool := connectAdminTestDB(t)
	compA, _ := createAdminTestCompetition(t, pool, "live", "")
	compB, _ := createAdminTestCompetition(t, pool, "live", "")
	issueA := insertAdminIssue(t, pool, compA)
	issueB := insertAdminIssue(t, pool, compB)

	app := newAdminTestApp()
	app.Patch("/api/warden/competitions/:id/issues/:issueId", middleware.AuthRequired, UpdateCompetitionIssue)

	if status := patchAdminIssue(app, compA, issueA, ""); status != http.StatusUnauthorized {
		t.Fatalf("unauthenticated admin issue patch: got %d want 401", status)
	}

	userToken, err := middleware.GenerateOrganizerAccessToken(uuid.NewString(), "player", "user", "player@example.test", "", false)
	if err != nil {
		t.Fatalf("generate participant token: %v", err)
	}
	if status := patchAdminIssue(app, compA, issueA, userToken); status != http.StatusForbidden {
		t.Fatalf("participant admin issue patch: got %d want 403", status)
	}

	wrongScopeToken, err := middleware.GenerateOrganizerAccessToken(uuid.NewString(), "warden", "warden", "warden@example.test", compB, false)
	if err != nil {
		t.Fatalf("generate wrong-scope token: %v", err)
	}
	if status := patchAdminIssue(app, compA, issueA, wrongScopeToken); status != http.StatusForbidden {
		t.Fatalf("wrong-scope admin issue patch: got %d want 403", status)
	}
	if got := adminIssueStatus(t, pool, issueA); got != "open" {
		t.Fatalf("unauthorized admin patch modified issue: %q", got)
	}

	organizerID := uuid.NewString()
	if _, err := pool.Exec(context.Background(), `
		INSERT INTO competition.organizer_credentials (id, competition_id, username, email, password_hash, role, status)
		VALUES ($1, $2::uuid, $3, $4, 'hash', 'organizer', 'active')
	`, organizerID, compA, "org-"+organizerID[:8], "org@example.test"); err != nil {
		t.Fatalf("insert active organizer credential: %v", err)
	}
	organizerToken, err := middleware.GenerateOrganizerAccessToken(organizerID, "org", "organizer", "org@example.test", compA, false)
	if err != nil {
		t.Fatalf("generate organizer token: %v", err)
	}
	if status := patchAdminIssue(app, compA, issueA, organizerToken); status != http.StatusOK {
		t.Fatalf("scoped organizer admin issue patch: got %d want 200", status)
	}
	if got := adminIssueStatus(t, pool, issueA); got != "resolved" {
		t.Fatalf("admin issue not updated: %q", got)
	}

	staffID := uuid.NewString()
	staffUsername := "warden-" + staffID[:8]
	staffEmail := staffUsername + "@example.test"
	if _, err := pool.Exec(context.Background(), `
		INSERT INTO competition.competition_staff (id, competition_id, core_user_id, role, status, username, email)
		VALUES ($1, $2::uuid, $3::uuid, 'warden', 'active', $4, $5)
	`, staffID, compA, uuid.NewString(), staffUsername, staffEmail); err != nil {
		t.Fatalf("insert admin staff: %v", err)
	}
	staffToken, err := middleware.GenerateOrganizerAccessToken(staffID, staffUsername, "warden", staffEmail, "", false)
	if err != nil {
		t.Fatalf("generate staff token: %v", err)
	}
	_, _ = pool.Exec(context.Background(), `UPDATE competition.issues SET status = 'investigating' WHERE id = $1::uuid`, issueA)
	if status := patchAdminIssue(app, compA, issueA, staffToken); status != http.StatusOK {
		t.Fatalf("active staff admin issue patch: got %d want 200", status)
	}

	// Path names competition A, issue belongs to competition B: must not update B.
	if status := patchAdminIssue(app, compA, issueB, organizerToken); status != http.StatusNotFound {
		t.Fatalf("cross-competition admin issue update: got %d want 404", status)
	}
	if got := adminIssueStatus(t, pool, issueB); got != "open" {
		t.Fatalf("cross-competition admin patch modified issue B: %q", got)
	}

	_, _ = pool.Exec(context.Background(), `UPDATE competition.competition_staff SET status = 'removed' WHERE id = $1::uuid`, staffID)
	if status := patchAdminIssue(app, compA, issueA, staffToken); status != http.StatusForbidden {
		t.Fatalf("removed staff admin issue patch: got %d want 403", status)
	}
}

func TestAdminIssueRoutesRequireAuthStaffScopeAndAuthenticatedReporters(t *testing.T) {
	pool := connectAdminTestDB(t)
	compA, _ := createAdminTestCompetition(t, pool, "live", "")
	compB, _ := createAdminTestCompetition(t, pool, "live", "")
	authApp := newAdminTestApp()
	authApp.Post("/api/warden/competitions/:id/issues", middleware.AuthRequired, ReportIssue)
	authApp.Get("/api/warden/competitions/:id/issues", middleware.AuthRequired, GetCompetitionIssues)
	noAuthApp := newAdminTestApp()
	noAuthApp.Post("/api/warden/competitions/:id/issues", ReportIssue)
	noAuthApp.Get("/api/warden/competitions/:id/issues", GetCompetitionIssues)

	do := func(app *fiber.App, method, path, body, token string) (int, string) {
		req := httptest.NewRequest(method, path, strings.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		if token != "" {
			req.Header.Set("Authorization", "Bearer "+token)
		}
		resp, err := app.Test(req)
		if err != nil {
			t.Fatalf("admin issue request: %v", err)
		}
		defer resp.Body.Close()
		b, _ := io.ReadAll(resp.Body)
		return resp.StatusCode, string(b)
	}

	if status, body := do(noAuthApp, "GET", "/api/warden/competitions/"+compA+"/issues", "", ""); status != http.StatusUnauthorized {
		t.Fatalf("anonymous admin issue list: got %d want 401 body=%s", status, body)
	}
	if status, body := do(noAuthApp, "POST", "/api/warden/competitions/"+compA+"/issues", `{"title":"anon","description":"anon"}`, ""); status != http.StatusUnauthorized {
		t.Fatalf("anonymous admin issue report: got %d want 401 body=%s", status, body)
	}

	playerUsername := "admin-player-" + uuid.NewString()[:8]
	playerToken, err := middleware.GenerateOrganizerAccessToken(uuid.NewString(), playerUsername, "user", playerUsername+"@example.test", "", false)
	if err != nil {
		t.Fatalf("generate admin participant token: %v", err)
	}
	if status, body := do(authApp, "GET", "/api/warden/competitions/"+compA+"/issues", "", playerToken); status != http.StatusForbidden {
		t.Fatalf("participant admin issue list: got %d want 403 body=%s", status, body)
	}

	reportBody := `{"title":"Admin spoof attempt","description":"details","category":"other","severity":"medium","reportedBy":"spoofed","reporter":"spoofed","username":"spoofed","role":"moderator","userRole":"moderator"}`
	if status, body := do(authApp, "POST", "/api/warden/competitions/"+compA+"/issues", reportBody, playerToken); status != http.StatusForbidden {
		t.Fatalf("participant admin issue report: got %d want 403 body=%s", status, body)
	}

	staffID := uuid.NewString()
	staffUsername := "admin-issues-staff-" + staffID[:8]
	if _, err := pool.Exec(context.Background(), `
		INSERT INTO competition.competition_staff (id, competition_id, core_user_id, role, status, username, email)
		VALUES ($1, $2::uuid, $3::uuid, 'warden', 'active', $4, $5)
	`, staffID, compA, uuid.NewString(), staffUsername, staffUsername+"@example.test"); err != nil {
		t.Fatalf("insert admin issue staff: %v", err)
	}
	staffToken, err := middleware.GenerateOrganizerAccessToken(staffID, staffUsername, "warden", staffUsername+"@example.test", compA, false)
	if err != nil {
		t.Fatalf("generate admin issue staff token: %v", err)
	}
	if status, body := do(authApp, "GET", "/api/warden/competitions/"+compA+"/issues", "", staffToken); status != http.StatusOK {
		t.Fatalf("staff admin issue list: got %d want 200 body=%s", status, body)
	}
	if status, body := do(authApp, "POST", "/api/warden/competitions/"+compA+"/issues", reportBody, staffToken); status != http.StatusCreated {
		t.Fatalf("staff admin issue report: got %d want 201 body=%s", status, body)
	}
	var storedReportedBy, storedRole string
	if err := pool.QueryRow(context.Background(), `
		SELECT reported_by, role FROM competition.issues
		WHERE competition_id = $1::uuid AND title = 'Admin spoof attempt'
		ORDER BY created_at DESC LIMIT 1
	`, compA).Scan(&storedReportedBy, &storedRole); err != nil {
		t.Fatalf("read admin stored issue reporter: %v", err)
	}
	if storedReportedBy != staffUsername || storedRole != "warden" {
		t.Fatalf("admin issue reporter mismatch: got by=%q role=%q want by=%q role=warden", storedReportedBy, storedRole, staffUsername)
	}
	otherStaff := uuid.NewString()
	otherUsername := "admin-issues-other-" + otherStaff[:8]
	if _, err := pool.Exec(context.Background(), `
		INSERT INTO competition.competition_staff (id, competition_id, core_user_id, role, status, username, email)
		VALUES ($1, $2::uuid, $3::uuid, 'warden', 'active', $4, $5)
	`, otherStaff, compB, uuid.NewString(), otherUsername, otherUsername+"@example.test"); err != nil {
		t.Fatalf("insert other admin issue staff: %v", err)
	}
	otherToken, err := middleware.GenerateOrganizerAccessToken(otherStaff, otherUsername, "warden", otherUsername+"@example.test", compB, false)
	if err != nil {
		t.Fatalf("generate other admin issue token: %v", err)
	}
	if status, body := do(authApp, "GET", "/api/warden/competitions/"+compA+"/issues", "", otherToken); status != http.StatusForbidden {
		t.Fatalf("foreign staff admin issue list: got %d want 403 body=%s", status, body)
	}
}
