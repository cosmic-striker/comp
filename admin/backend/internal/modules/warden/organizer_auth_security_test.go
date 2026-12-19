package warden

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/ExoQuest/exoquest-competition-config-backend-go/internal/middleware"
	"github.com/gofiber/fiber/v2"
	"github.com/golang-jwt/jwt/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
)

func adminOrganizerVerifyApp() *fiber.App {
	app := fiber.New()
	app.Post("/api/competitions/organizer/verify-token", VerifyOrganizerToken)
	return app
}

func postAdminOrganizerToken(app *fiber.App, token string) (int, map[string]any) {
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

func insertAdminCredential(t *testing.T, pool *pgxpool.Pool, compID, status, token string, expires time.Time) string {
	t.Helper()
	id := uuid.NewString()
	username := "cred-" + id[:8]
	_, err := pool.Exec(context.Background(), `
		INSERT INTO competition.organizer_credentials (
			id, competition_id, username, email, password_hash, role, status, one_time_login_token, token_expires_at
		) VALUES ($1, $2::uuid, $3, $4, 'hash', 'organizer', $5, $6, $7)
	`, id, compID, username, username+"@example.test", status, token, expires)
	if err != nil {
		t.Fatalf("insert admin credential: %v", err)
	}
	return id
}

func insertAdminStaff(t *testing.T, pool *pgxpool.Pool, compID, role, status, token string, expires time.Time) string {
	t.Helper()
	id := uuid.NewString()
	username := "staff-" + id[:8]
	_, err := pool.Exec(context.Background(), `
		INSERT INTO competition.competition_staff (
			id, competition_id, core_user_id, role, status, username, email, one_time_login_token, token_expires_at
		) VALUES ($1, $2::uuid, $3::uuid, $4, $5, $6, $7, $8, $9)
	`, id, compID, uuid.NewString(), role, status, username, username+"@example.test", token, expires)
	if err != nil {
		t.Fatalf("insert admin staff: %v", err)
	}
	return id
}

func storedAdminLoginToken(t *testing.T, pool *pgxpool.Pool, table, id string) *string {
	t.Helper()
	var token *string
	if err := pool.QueryRow(context.Background(), "SELECT one_time_login_token FROM competition."+table+" WHERE id = $1::uuid", id).Scan(&token); err != nil {
		t.Fatalf("read login token from %s: %v", table, err)
	}
	return token
}

func TestAdminVerifyOrganizerTokenConsumesCredentialOnce(t *testing.T) {
	pool := connectAdminTestDB(t)
	compID, _ := createAdminTestCompetition(t, pool, "live", "")
	app := adminOrganizerVerifyApp()
	token := "admin-org-once-" + uuid.NewString()
	credID := insertAdminCredential(t, pool, compID, "active", token, time.Now().UTC().Add(time.Hour))

	status, body := postAdminOrganizerToken(app, token)
	if status != http.StatusOK {
		t.Fatalf("active credential token: status=%d body=%v", status, body)
	}
	authToken, _ := body["token"].(string)
	if authToken == "" {
		t.Fatalf("missing session token: %v", body)
	}
	var claims middleware.JWTClaims
	parsed, err := jwt.ParseWithClaims(authToken, &claims, func(*jwt.Token) (any, error) {
		return []byte(adminTestSecret), nil
	})
	if err != nil || !parsed.Valid || claims.CompetitionID != compID || claims.UserID != credID {
		t.Fatalf("unexpected claims: %+v err=%v", claims, err)
	}
	if got := storedAdminLoginToken(t, pool, "organizer_credentials", credID); got != nil {
		t.Fatalf("credential token not cleared: %q", *got)
	}
	status, body = postAdminOrganizerToken(app, token)
	if status != http.StatusUnauthorized {
		t.Fatalf("reused credential token: status=%d body=%v", status, body)
	}
}

func TestAdminVerifyOrganizerTokenBurnsSuspendedAndRejectedCredentials(t *testing.T) {
	pool := connectAdminTestDB(t)
	compID, _ := createAdminTestCompetition(t, pool, "live", "")
	app := adminOrganizerVerifyApp()
	for _, accountStatus := range []string{"suspended", "removed", "rejected"} {
		token := "admin-org-" + accountStatus + "-" + uuid.NewString()
		id := insertAdminCredential(t, pool, compID, accountStatus, token, time.Now().UTC().Add(time.Hour))
		status, body := postAdminOrganizerToken(app, token)
		if status != http.StatusForbidden {
			t.Fatalf("%s credential token: status=%d body=%v", accountStatus, status, body)
		}
		if got := storedAdminLoginToken(t, pool, "organizer_credentials", id); got != nil {
			t.Fatalf("%s credential token not burned: %q", accountStatus, *got)
		}
		status, _ = postAdminOrganizerToken(app, token)
		if status != http.StatusUnauthorized {
			t.Fatalf("burned %s credential token accepted again: status=%d", accountStatus, status)
		}
	}
}

func TestAdminVerifyOrganizerTokenConsumesStaffOnce(t *testing.T) {
	pool := connectAdminTestDB(t)
	compID, _ := createAdminTestCompetition(t, pool, "live", "")
	app := adminOrganizerVerifyApp()
	token := "admin-staff-once-" + uuid.NewString()
	id := insertAdminStaff(t, pool, compID, "warden", "active", token, time.Now().UTC().Add(time.Hour))
	status, body := postAdminOrganizerToken(app, token)
	if status != http.StatusOK {
		t.Fatalf("active staff token: status=%d body=%v", status, body)
	}
	if got := storedAdminLoginToken(t, pool, "competition_staff", id); got != nil {
		t.Fatalf("staff token not cleared: %q", *got)
	}
	status, _ = postAdminOrganizerToken(app, token)
	if status != http.StatusUnauthorized {
		t.Fatalf("reused staff token: status=%d", status)
	}
}

func TestAdminVerifyOrganizerTokenBurnsSuspendedAndRemovedStaff(t *testing.T) {
	pool := connectAdminTestDB(t)
	compID, _ := createAdminTestCompetition(t, pool, "live", "")
	app := adminOrganizerVerifyApp()
	for _, accountStatus := range []string{"suspended", "removed"} {
		token := "admin-staff-" + accountStatus + "-" + uuid.NewString()
		id := insertAdminStaff(t, pool, compID, "warden", accountStatus, token, time.Now().UTC().Add(time.Hour))
		status, body := postAdminOrganizerToken(app, token)
		if status != http.StatusForbidden {
			t.Fatalf("%s staff token: status=%d body=%v", accountStatus, status, body)
		}
		if got := storedAdminLoginToken(t, pool, "competition_staff", id); got != nil {
			t.Fatalf("%s staff token not burned: %q", accountStatus, *got)
		}
	}
}

func TestAdminVerifyOrganizerTokenRejectsExpired(t *testing.T) {
	pool := connectAdminTestDB(t)
	compID, _ := createAdminTestCompetition(t, pool, "live", "")
	app := adminOrganizerVerifyApp()
	for _, kind := range []string{"credential", "staff"} {
		token := "admin-expired-" + kind + "-" + uuid.NewString()
		expires := time.Now().UTC().Add(-time.Hour)
		if kind == "credential" {
			_ = insertAdminCredential(t, pool, compID, "active", token, expires)
		} else {
			_ = insertAdminStaff(t, pool, compID, "warden", "active", token, expires)
		}
		status, body := postAdminOrganizerToken(app, token)
		if status != http.StatusUnauthorized {
			t.Fatalf("expired %s token: status=%d body=%v", kind, status, body)
		}
		if _, ok := body["token"]; ok {
			t.Fatalf("expired %s token issued session: %v", kind, body)
		}
	}
}

func TestAdminStaleScopedStaffAndCredentialTokensDenied(t *testing.T) {
	pool := connectAdminTestDB(t)
	compID, slug := createAdminTestCompetition(t, pool, "live", "")
	staffID := insertAdminStaff(t, pool, compID, "warden", "active", "", time.Now().UTC().Add(time.Hour))
	staffUsername := "staff-" + staffID[:8]
	staffToken, err := middleware.GenerateOrganizerAccessToken(staffID, staffUsername, "warden", staffUsername+"@example.test", compID, false)
	if err != nil {
		t.Fatalf("generate staff token: %v", err)
	}
	credID := insertAdminCredential(t, pool, compID, "active", "", time.Now().UTC().Add(time.Hour))
	credUsername := "cred-" + credID[:8]
	credToken, err := middleware.GenerateOrganizerAccessToken(credID, credUsername, "organizer", credUsername+"@example.test", slug, false)
	if err != nil {
		t.Fatalf("generate credential token: %v", err)
	}

	app := fiber.New()
	app.Get("/api/warden/competitions/:id/staff", middleware.AuthRequired, GetCompetitionStaff)
	getStaff := func(token string) int {
		req := httptest.NewRequest("GET", "/api/warden/competitions/"+compID+"/staff", nil)
		req.Header.Set("Authorization", "Bearer "+token)
		resp, err := app.Test(req)
		if err != nil {
			t.Fatalf("staff request: %v", err)
		}
		resp.Body.Close()
		return resp.StatusCode
	}

	if status := getStaff(staffToken); status != http.StatusOK {
		t.Fatalf("active scoped staff token: got %d want 200", status)
	}
	if _, err := pool.Exec(context.Background(), `UPDATE competition.competition_staff SET status = 'removed' WHERE id = $1::uuid`, staffID); err != nil {
		t.Fatalf("remove staff: %v", err)
	}
	if status := getStaff(staffToken); status != http.StatusForbidden {
		t.Fatalf("removed scoped staff token: got %d want 403", status)
	}

	if status := getStaff(credToken); status != http.StatusOK {
		t.Fatalf("active scoped credential token: got %d want 200", status)
	}
	if _, err := pool.Exec(context.Background(), `UPDATE competition.organizer_credentials SET status = 'suspended' WHERE id = $1::uuid`, credID); err != nil {
		t.Fatalf("suspend credential: %v", err)
	}
	if status := getStaff(credToken); status != http.StatusForbidden {
		t.Fatalf("suspended scoped credential token: got %d want 403", status)
	}
}
