package competitions

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/ExoQuest/exoquest-competition-backend-go/internal/config"
	"github.com/ExoQuest/exoquest-competition-backend-go/internal/middleware"
	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
)

func organizerVerifyApp() *fiber.App {
	app := fiber.New()
	app.Post("/api/competitions/organizer/verify-token", VerifyOrganizerToken)
	return app
}

func postOrganizerToken(app *fiber.App, token string) (int, map[string]any) {
	req := httptest.NewRequest("POST", "/api/competitions/organizer/verify-token", strings.NewReader(`{"token":"`+token+`"}`))
	req.Header.Set("Content-Type", "application/json")
	resp, err := app.Test(req)
	if err != nil {
		panic(err)
	}
	defer resp.Body.Close()
	var body map[string]any
	_ = json.NewDecoder(resp.Body).Decode(&body)
	return resp.StatusCode, body
}

func insertOrganizerCredential(t *testing.T, pool *pgxpool.Pool, compID, status, token string, expires time.Time) (string, string) {
	t.Helper()
	id := uuid.NewString()
	username := "cred-" + id[:8]
	email := username + "@example.test"
	_, err := pool.Exec(context.Background(), `
		INSERT INTO competition.organizer_credentials (
			id, competition_id, username, email, password_hash, role, status, one_time_login_token, token_expires_at
		) VALUES ($1, $2::uuid, $3, $4, 'hash', 'organizer', $5, $6, $7)
	`, id, compID, username, email, status, token, expires)
	if err != nil {
		t.Fatalf("insert organizer credential: %v", err)
	}
	return id, email
}

func insertCompetitionStaff(t *testing.T, pool *pgxpool.Pool, compID, role, status, token string, expires time.Time) (string, string) {
	t.Helper()
	id := uuid.NewString()
	username := "staff-" + id[:8]
	email := username + "@example.test"
	_, err := pool.Exec(context.Background(), `
		INSERT INTO competition.competition_staff (
			id, competition_id, core_user_id, role, status, username, email, one_time_login_token, token_expires_at
		) VALUES ($1, $2::uuid, $3::uuid, $4, $5, $6, $7, $8, $9)
	`, id, compID, uuid.NewString(), role, status, username, email, token, expires)
	if err != nil {
		t.Fatalf("insert competition staff: %v", err)
	}
	return id, email
}

func storedLoginToken(t *testing.T, pool *pgxpool.Pool, table, id string) *string {
	t.Helper()
	var token *string
	query := "SELECT one_time_login_token FROM competition." + table + " WHERE id = $1::uuid"
	if err := pool.QueryRow(context.Background(), query, id).Scan(&token); err != nil {
		t.Fatalf("read login token from %s: %v", table, err)
	}
	return token
}

func TestVerifyOrganizerTokenConsumesCredentialTokenOnce(t *testing.T) {
	pool := connectTestCompetitionDB(t)
	secret := "01234567890123456789012345678901"
	config.AppConfig = &config.Config{JWTSecret: secret, JWTRefreshSecret: secret}
	compID, _ := createTestCompetition(t, pool, "live", "")
	app := organizerVerifyApp()

	token := "org-once-" + uuid.NewString()
	id, email := insertOrganizerCredential(t, pool, compID, "active", token, time.Now().UTC().Add(time.Hour))

	status, body := postOrganizerToken(app, token)
	if status != http.StatusOK {
		t.Fatalf("active credential token: status=%d body=%v", status, body)
	}
	authToken, _ := body["token"].(string)
	if authToken == "" {
		t.Fatalf("expected session token in response: %v", body)
	}
	claims, err := middleware.ParseToken(authToken, secret)
	if err != nil || claims.CompetitionID != compID || claims.UserID != id {
		t.Fatalf("unexpected session claims: %+v err=%v", claims, err)
	}
	if got := storedLoginToken(t, pool, "organizer_credentials", id); got != nil {
		t.Fatalf("credential token was not cleared: %q", *got)
	}

	status, body = postOrganizerToken(app, token)
	if status != http.StatusUnauthorized {
		t.Fatalf("reused credential token: status=%d body=%v", status, body)
	}
	_ = email
}

func TestVerifyOrganizerTokenBurnsSuspendedAndRejectedCredentials(t *testing.T) {
	pool := connectTestCompetitionDB(t)
	secret := "01234567890123456789012345678901"
	config.AppConfig = &config.Config{JWTSecret: secret, JWTRefreshSecret: secret}
	compID, _ := createTestCompetition(t, pool, "live", "")
	app := organizerVerifyApp()

	for _, accountStatus := range []string{"suspended", "removed", "rejected"} {
		token := "org-" + accountStatus + "-" + uuid.NewString()
		id, _ := insertOrganizerCredential(t, pool, compID, accountStatus, token, time.Now().UTC().Add(time.Hour))
		status, body := postOrganizerToken(app, token)
		if status != http.StatusForbidden {
			t.Fatalf("%s credential token: status=%d body=%v", accountStatus, status, body)
		}
		if got := storedLoginToken(t, pool, "organizer_credentials", id); got != nil {
			t.Fatalf("%s credential token was not burned: %q", accountStatus, *got)
		}
		status, _ = postOrganizerToken(app, token)
		if status != http.StatusUnauthorized {
			t.Fatalf("burned %s credential token accepted again: status=%d", accountStatus, status)
		}
	}
}

func TestVerifyOrganizerTokenConsumesStaffTokenOnce(t *testing.T) {
	pool := connectTestCompetitionDB(t)
	secret := "01234567890123456789012345678901"
	config.AppConfig = &config.Config{JWTSecret: secret, JWTRefreshSecret: secret}
	compID, _ := createTestCompetition(t, pool, "live", "")
	app := organizerVerifyApp()

	token := "staff-once-" + uuid.NewString()
	id, _ := insertCompetitionStaff(t, pool, compID, "warden", "active", token, time.Now().UTC().Add(time.Hour))
	status, body := postOrganizerToken(app, token)
	if status != http.StatusOK {
		t.Fatalf("active staff token: status=%d body=%v", status, body)
	}
	if got := storedLoginToken(t, pool, "competition_staff", id); got != nil {
		t.Fatalf("staff token was not cleared: %q", *got)
	}
	status, _ = postOrganizerToken(app, token)
	if status != http.StatusUnauthorized {
		t.Fatalf("reused staff token: status=%d", status)
	}
}

func TestVerifyOrganizerTokenBurnsSuspendedAndRemovedStaffTokens(t *testing.T) {
	pool := connectTestCompetitionDB(t)
	secret := "01234567890123456789012345678901"
	config.AppConfig = &config.Config{JWTSecret: secret, JWTRefreshSecret: secret}
	compID, _ := createTestCompetition(t, pool, "live", "")
	app := organizerVerifyApp()

	for _, accountStatus := range []string{"suspended", "removed"} {
		token := "staff-" + accountStatus + "-" + uuid.NewString()
		id, _ := insertCompetitionStaff(t, pool, compID, "warden", accountStatus, token, time.Now().UTC().Add(time.Hour))
		status, body := postOrganizerToken(app, token)
		if status != http.StatusForbidden {
			t.Fatalf("%s staff token: status=%d body=%v", accountStatus, status, body)
		}
		if got := storedLoginToken(t, pool, "competition_staff", id); got != nil {
			t.Fatalf("%s staff token was not burned: %q", accountStatus, *got)
		}
	}
}

func TestVerifyOrganizerTokenRejectsExpiredWithoutIssuingSession(t *testing.T) {
	pool := connectTestCompetitionDB(t)
	secret := "01234567890123456789012345678901"
	config.AppConfig = &config.Config{JWTSecret: secret, JWTRefreshSecret: secret}
	compID, _ := createTestCompetition(t, pool, "live", "")
	app := organizerVerifyApp()

	for _, kind := range []string{"credential", "staff"} {
		token := "expired-" + kind + "-" + uuid.NewString()
		expires := time.Now().UTC().Add(-time.Hour)
		if kind == "credential" {
			_, _ = insertOrganizerCredential(t, pool, compID, "active", token, expires)
		} else {
			_, _ = insertCompetitionStaff(t, pool, compID, "warden", "active", token, expires)
		}
		status, body := postOrganizerToken(app, token)
		if status != http.StatusUnauthorized {
			t.Fatalf("expired %s token: status=%d body=%v", kind, status, body)
		}
		if _, ok := body["token"]; ok {
			t.Fatalf("expired %s token issued session: %v", kind, body)
		}
	}
}

func TestScopedStaffTokenRejectedAfterRemovalOnStaffList(t *testing.T) {
	pool := connectTestCompetitionDB(t)
	secret := "01234567890123456789012345678901"
	config.AppConfig = &config.Config{JWTSecret: secret, JWTRefreshSecret: secret}
	compID, slug := createTestCompetition(t, pool, "live", "")
	staffID, staffEmail := insertCompetitionStaff(t, pool, compID, "warden", "active", "", time.Time{})
	var username string
	if err := pool.QueryRow(context.Background(), `SELECT username FROM competition.competition_staff WHERE id = $1::uuid`, staffID).Scan(&username); err != nil {
		t.Fatalf("read staff username: %v", err)
	}
	token, err := middleware.GenerateOrganizerAccessToken(staffID, username, "warden", staffEmail, slug)
	if err != nil {
		t.Fatalf("generate staff token: %v", err)
	}
	app := fiber.New()
	app.Get("/api/competitions/:id/staff", middleware.AuthRequired, ListCompetitionWardens)
	get := func() int {
		req := httptest.NewRequest("GET", "/api/competitions/"+compID+"/staff", nil)
		req.Header.Set("Authorization", "Bearer "+token)
		resp, err := app.Test(req)
		if err != nil {
			t.Fatalf("staff list request: %v", err)
		}
		resp.Body.Close()
		return resp.StatusCode
	}
	if status := get(); status != http.StatusOK {
		t.Fatalf("active scoped staff list: got %d want 200", status)
	}
	if _, err := pool.Exec(context.Background(), `UPDATE competition.competition_staff SET status = 'removed' WHERE id = $1::uuid`, staffID); err != nil {
		t.Fatalf("remove staff: %v", err)
	}
	if status := get(); status != http.StatusForbidden {
		t.Fatalf("removed scoped staff list: got %d want 403", status)
	}
}
