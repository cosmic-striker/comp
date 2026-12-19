package warden

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"

	"github.com/google/uuid"
)

func adminVerifyRequest(app interface {
	Test(*http.Request, ...int) (*http.Response, error)
}, token string) (int, string) {
	body := strings.NewReader(`{"token":"` + token + `"}`)
	req := httptest.NewRequest("POST", "/api/competitions/verify-email-token", body)
	req.Header.Set("Content-Type", "application/json")
	resp, err := app.Test(req)
	if err != nil {
		return 0, err.Error()
	}
	defer resp.Body.Close()
	b, _ := io.ReadAll(resp.Body)
	return resp.StatusCode, string(b)
}

func TestAdminVerifyCompetitionEmailTokenSingleUse(t *testing.T) {
	pool := connectAdminTestDB(t)
	app := newAdminTestApp()
	app.Post("/api/competitions/verify-email-token", VerifyCompetitionEmailToken)
	token := "admin-verify-" + uuid.NewString()
	compID, _ := createAdminTestCompetition(t, pool, "pending_email_verification", token)

	status, body := adminVerifyRequest(app, token)
	if status != 200 {
		t.Fatalf("first verification: status=%d body=%s", status, body)
	}
	var storedToken *string
	var verified bool
	var statusValue, approval string
	if err := pool.QueryRow(context.Background(), `
		SELECT email_verification_token, email_verified, status, approval_status
		FROM competition.competitions WHERE id = $1::uuid
	`, compID).Scan(&storedToken, &verified, &statusValue, &approval); err != nil {
		t.Fatalf("read competition: %v", err)
	}
	if storedToken != nil {
		t.Fatalf("token was not cleared: %q", *storedToken)
	}
	if !verified || statusValue != "pending_approval" || approval != "pending" {
		t.Fatalf("unexpected state: verified=%v status=%q approval=%q", verified, statusValue, approval)
	}
	status, body = adminVerifyRequest(app, token)
	if status != http.StatusNotFound && status != http.StatusBadRequest {
		t.Fatalf("reused token accepted: status=%d body=%s", status, body)
	}
}

func TestAdminVerifyCompetitionEmailTokenConcurrent(t *testing.T) {
	pool := connectAdminTestDB(t)
	app := newAdminTestApp()
	app.Post("/api/competitions/verify-email-token", VerifyCompetitionEmailToken)
	token := "admin-verify-race-" + uuid.NewString()
	compID, _ := createAdminTestCompetition(t, pool, "pending_email_verification", token)
	var wg sync.WaitGroup
	codes := make([]int, 2)
	for i := range codes {
		wg.Add(1)
		go func(i int) {
			defer wg.Done()
			codes[i], _ = adminVerifyRequest(app, token)
		}(i)
	}
	wg.Wait()
	successes := 0
	for _, code := range codes {
		if code == 200 {
			successes++
		} else if code != http.StatusNotFound && code != http.StatusBadRequest {
			t.Fatalf("unexpected concurrent verification status: %d", code)
		}
	}
	if successes != 1 {
		t.Fatalf("expected exactly one successful verification, got codes=%v", codes)
	}
	var storedToken *string
	if err := pool.QueryRow(context.Background(), `SELECT email_verification_token FROM competition.competitions WHERE id = $1::uuid`, compID).Scan(&storedToken); err != nil {
		t.Fatalf("read token: %v", err)
	}
	if storedToken != nil {
		t.Fatalf("token not cleared after concurrent verification: %q", *storedToken)
	}
}

func TestAdminVerifyCompetitionEmailTokenExpired(t *testing.T) {
	pool := connectAdminTestDB(t)
	app := newAdminTestApp()
	app.Post("/api/competitions/verify-email-token", VerifyCompetitionEmailToken)
	token := "admin-expired-" + uuid.NewString()
	compID, _ := createAdminTestCompetition(t, pool, "pending_email_verification", token)
	_, _ = pool.Exec(context.Background(), `UPDATE competition.competitions SET token_expires_at = NOW() - interval '1 hour' WHERE id = $1::uuid`, compID)
	status, body := adminVerifyRequest(app, token)
	if status != http.StatusBadRequest {
		t.Fatalf("expired verification: status=%d body=%s", status, body)
	}
	status, body = adminVerifyRequest(app, token)
	if status != http.StatusBadRequest {
		t.Fatalf("expired verification second request: status=%d body=%s", status, body)
	}
}

func TestAdminVerifyCompetitionEmailTokenResponseDoesNotLeakToken(t *testing.T) {
	pool := connectAdminTestDB(t)
	app := newAdminTestApp()
	app.Post("/api/competitions/verify-email-token", VerifyCompetitionEmailToken)
	token := "admin-response-" + uuid.NewString()
	createAdminTestCompetition(t, pool, "pending_email_verification", token)
	status, body := adminVerifyRequest(app, token)
	if status != 200 {
		t.Fatalf("verification failed: %d %s", status, body)
	}
	var payload map[string]any
	if err := json.Unmarshal([]byte(body), &payload); err != nil {
		t.Fatalf("decode response: %v", err)
	}
	comp, _ := payload["competition"].(map[string]any)
	if comp == nil {
		t.Fatalf("missing competition: %s", body)
	}
	if value, ok := comp["emailVerificationToken"]; ok && value != nil && value != "" {
		t.Fatalf("response leaked verification token: %v", value)
	}
}

func TestAdminSubmitHostRequestHidesVerificationTokenAndStillRequiresIt(t *testing.T) {
	pool := connectAdminTestDB(t)
	app := newAdminTestApp()
	app.Post("/api/competitions/request", SubmitHostRequest)
	app.Post("/api/competitions/verify-email-token", VerifyCompetitionEmailToken)

	email := "admin-host-" + uuid.NewString()[:8] + "@example.test"
	title := "Admin token leak test " + uuid.NewString()[:8]
	payload := `{"title":"` + title + `","description":"desc","slug":"admin-leak-` + uuid.NewString()[:8] + `","plan":"pro","participationType":"team","teamSize":4,"rules":"r","organizerName":"Org","organizerEmail":"` + email + `","organization":"Org","contactPhone":"123","startTime":"2099-01-01T00:00:00Z","endTime":"2099-01-02T00:00:00Z"}`
	req := httptest.NewRequest("POST", "/api/competitions/request", strings.NewReader(payload))
	req.Header.Set("Content-Type", "application/json")
	resp, err := app.Test(req)
	if err != nil {
		t.Fatalf("submit admin host request: %v", err)
	}
	defer resp.Body.Close()
	bodyBytes, _ := io.ReadAll(resp.Body)
	body := string(bodyBytes)
	if resp.StatusCode != http.StatusCreated {
		t.Fatalf("submit admin host request: status=%d body=%s", resp.StatusCode, body)
	}

	var payloadMap map[string]any
	if err := json.Unmarshal(bodyBytes, &payloadMap); err != nil {
		t.Fatalf("decode admin submit response: %v body=%s", err, body)
	}
	comp, _ := payloadMap["competition"].(map[string]any)
	if comp == nil {
		t.Fatalf("missing competition in admin submit response: %s", body)
	}
	if _, exists := comp["emailVerificationToken"]; exists || strings.Contains(body, "emailVerificationToken") {
		t.Fatalf("admin submit response leaks verification token key: %s", body)
	}

	var compID, storedToken string
	if err := pool.QueryRow(context.Background(), `
		SELECT id::text, COALESCE(email_verification_token, '')
		FROM competition.competitions WHERE title = $1
	`, title).Scan(&compID, &storedToken); err != nil {
		t.Fatalf("read submitted admin competition: %v", err)
	}
	if storedToken == "" {
		t.Fatal("submitted admin competition did not receive a server-side verification token")
	}
	if strings.Contains(body, storedToken) {
		t.Fatalf("admin submit response leaks stored token value %q: %s", storedToken, body)
	}

	status, uuidBody := adminVerifyRequest(app, compID)
	if status != http.StatusNotFound && status != http.StatusBadRequest {
		t.Fatalf("admin competition UUID accepted as token: status=%d body=%s", status, uuidBody)
	}
	status, verifyBody := adminVerifyRequest(app, storedToken)
	if status != http.StatusOK {
		t.Fatalf("admin valid token verification failed: status=%d body=%s", status, verifyBody)
	}
	if strings.Contains(verifyBody, storedToken) || strings.Contains(verifyBody, "emailVerificationToken") {
		t.Fatalf("admin verification response leaked token: %s", verifyBody)
	}
	status, replayBody := adminVerifyRequest(app, storedToken)
	if status != http.StatusNotFound && status != http.StatusBadRequest {
		t.Fatalf("admin replayed token accepted: status=%d body=%s", status, replayBody)
	}
}
