package competitions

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

func verifyTokenRequest(app interface {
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

func TestVerifyCompetitionEmailTokenIsSingleUse(t *testing.T) {
	pool := connectTestCompetitionDB(t)
	app := newPublicTestApp()
	app.Post("/api/competitions/verify-email-token", VerifyCompetitionEmailToken)

	token := "verify-" + uuid.NewString()
	compID, _ := createTestCompetition(t, pool, "pending_email_verification", token)

	status, body := verifyTokenRequest(app, token)
	if status != 200 {
		t.Fatalf("first verification: status=%d body=%s", status, body)
	}

	var storedToken *string
	var emailVerified bool
	var statusValue, approvalStatus string
	err := pool.QueryRow(context.Background(), `
		SELECT email_verification_token, email_verified, status, approval_status
		FROM competition.competitions WHERE id = $1::uuid
	`, compID).Scan(&storedToken, &emailVerified, &statusValue, &approvalStatus)
	if err != nil {
		t.Fatalf("read competition after verification: %v", err)
	}
	if storedToken != nil {
		t.Fatalf("verification token was not cleared: %q", *storedToken)
	}
	if !emailVerified || statusValue != "pending_approval" || approvalStatus != "pending" {
		t.Fatalf("unexpected competition state: verified=%v status=%q approval=%q", emailVerified, statusValue, approvalStatus)
	}

	status, body = verifyTokenRequest(app, token)
	if status != http.StatusNotFound && status != http.StatusBadRequest {
		t.Fatalf("reused token must be rejected, got status=%d body=%s", status, body)
	}
}

func TestVerifyCompetitionEmailTokenConcurrentSingleSpend(t *testing.T) {
	pool := connectTestCompetitionDB(t)
	app := newPublicTestApp()
	app.Post("/api/competitions/verify-email-token", VerifyCompetitionEmailToken)

	token := "verify-race-" + uuid.NewString()
	compID, _ := createTestCompetition(t, pool, "pending_email_verification", token)

	var wg sync.WaitGroup
	statuses := make([]int, 2)
	bodies := make([]string, 2)
	for i := range statuses {
		wg.Add(1)
		go func(i int) {
			defer wg.Done()
			statuses[i], bodies[i] = verifyTokenRequest(app, token)
		}(i)
	}
	wg.Wait()

	successes := 0
	for i, status := range statuses {
		if status == 200 {
			successes++
		} else if status != http.StatusNotFound && status != http.StatusBadRequest {
			t.Fatalf("unexpected concurrent response status=%d body=%s", status, bodies[i])
		}
	}
	if successes != 1 {
		t.Fatalf("expected exactly one successful verification, got %d statuses=%v bodies=%v", successes, statuses, bodies)
	}

	var storedToken *string
	if err := pool.QueryRow(context.Background(), `SELECT email_verification_token FROM competition.competitions WHERE id = $1::uuid`, compID).Scan(&storedToken); err != nil {
		t.Fatalf("read token: %v", err)
	}
	if storedToken != nil {
		t.Fatalf("token must remain cleared, got %q", *storedToken)
	}
}

func TestVerifyCompetitionEmailTokenExpired(t *testing.T) {
	pool := connectTestCompetitionDB(t)
	app := newPublicTestApp()
	app.Post("/api/competitions/verify-email-token", VerifyCompetitionEmailToken)

	token := "verify-expired-" + uuid.NewString()
	compID, _ := createTestCompetition(t, pool, "pending_email_verification", token)
	if _, err := pool.Exec(context.Background(), `UPDATE competition.competitions SET token_expires_at = NOW() - interval '1 hour' WHERE id = $1::uuid`, compID); err != nil {
		t.Fatalf("expire token: %v", err)
	}
	status, body := verifyTokenRequest(app, token)
	if status != http.StatusBadRequest {
		t.Fatalf("expected 400 for expired token, got %d body=%s", status, body)
	}
	var emailVerified bool
	var statusValue string
	if err := pool.QueryRow(context.Background(), `SELECT email_verified, status FROM competition.competitions WHERE id = $1::uuid`, compID).Scan(&emailVerified, &statusValue); err != nil {
		t.Fatalf("read expired competition: %v", err)
	}
	if emailVerified || statusValue != "pending_email_verification" {
		t.Fatalf("expired verification changed state: verified=%v status=%q", emailVerified, statusValue)
	}
}

func TestVerifyCompetitionEmailTokenResponseClearsToken(t *testing.T) {
	pool := connectTestCompetitionDB(t)
	app := newPublicTestApp()
	app.Post("/api/competitions/verify-email-token", VerifyCompetitionEmailToken)
	token := "verify-response-" + uuid.NewString()
	createTestCompetition(t, pool, "pending_email_verification", token)
	status, body := verifyTokenRequest(app, token)
	if status != 200 {
		t.Fatalf("verification failed: %d %s", status, body)
	}
	var payload map[string]any
	if err := json.Unmarshal([]byte(body), &payload); err != nil {
		t.Fatalf("decode response: %v", err)
	}
	comp, _ := payload["competition"].(map[string]any)
	if comp == nil {
		t.Fatalf("missing competition in response: %s", body)
	}
	if tokenValue, ok := comp["emailVerificationToken"]; ok && tokenValue != nil && tokenValue != "" {
		t.Fatalf("response leaked verification token: %v", tokenValue)
	}
}

func TestSubmitHostRequestHidesVerificationTokenAndStillRequiresIt(t *testing.T) {
	pool := connectTestCompetitionDB(t)
	app := newPublicTestApp()
	app.Post("/api/competitions/request", SubmitHostRequest)
	app.Post("/api/competitions/verify-email-token", VerifyCompetitionEmailToken)

	email := "host-" + uuid.NewString()[:8] + "@example.test"
	title := "Token leak test " + uuid.NewString()[:8]
	payload := `{"title":"` + title + `","description":"desc","slug":"leak-` + uuid.NewString()[:8] + `","plan":"pro","participationType":"team","teamSize":4,"rules":"r","organizerName":"Org","organizerEmail":"` + email + `","organization":"Org","contactPhone":"123","startTime":"2099-01-01T00:00:00Z","endTime":"2099-01-02T00:00:00Z"}`
	req := httptest.NewRequest("POST", "/api/competitions/request", strings.NewReader(payload))
	req.Header.Set("Content-Type", "application/json")
	resp, err := app.Test(req)
	if err != nil {
		t.Fatalf("submit host request: %v", err)
	}
	defer resp.Body.Close()
	bodyBytes, _ := io.ReadAll(resp.Body)
	body := string(bodyBytes)
	if resp.StatusCode != http.StatusCreated {
		t.Fatalf("submit host request: status=%d body=%s", resp.StatusCode, body)
	}

	var payloadMap map[string]any
	if err := json.Unmarshal(bodyBytes, &payloadMap); err != nil {
		t.Fatalf("decode submit response: %v body=%s", err, body)
	}
	comp, _ := payloadMap["competition"].(map[string]any)
	if comp == nil {
		t.Fatalf("missing competition in submit response: %s", body)
	}
	if _, exists := comp["emailVerificationToken"]; exists {
		t.Fatalf("submit response includes emailVerificationToken: %s", body)
	}
	if strings.Contains(body, "emailVerificationToken") {
		t.Fatalf("submit response leaks verification token key: %s", body)
	}

	var compID, storedToken string
	if err := pool.QueryRow(context.Background(), `
		SELECT id::text, COALESCE(email_verification_token, '')
		FROM competition.competitions WHERE title = $1
	`, title).Scan(&compID, &storedToken); err != nil {
		t.Fatalf("read submitted competition: %v", err)
	}
	if storedToken == "" {
		t.Fatal("submitted competition did not receive a server-side verification token")
	}
	if strings.Contains(body, storedToken) {
		t.Fatalf("submit response leaks stored token value %q: %s", storedToken, body)
	}

	status, uuidBody := verifyTokenRequest(app, compID)
	if status != http.StatusNotFound && status != http.StatusBadRequest {
		t.Fatalf("competition UUID was accepted as verification token: status=%d body=%s", status, uuidBody)
	}
	var verified bool
	if err := pool.QueryRow(context.Background(), `SELECT email_verified FROM competition.competitions WHERE id = $1::uuid`, compID).Scan(&verified); err != nil {
		t.Fatalf("read verified state: %v", err)
	}
	if verified {
		t.Fatal("UUID token verification changed email_verified")
	}

	status, verifyBody := verifyTokenRequest(app, storedToken)
	if status != http.StatusOK {
		t.Fatalf("valid token verification failed: status=%d body=%s", status, verifyBody)
	}
	if strings.Contains(verifyBody, storedToken) || strings.Contains(verifyBody, "emailVerificationToken") {
		t.Fatalf("verification response leaked token: %s", verifyBody)
	}
	status, replayBody := verifyTokenRequest(app, storedToken)
	if status != http.StatusNotFound && status != http.StatusBadRequest {
		t.Fatalf("replayed token accepted: status=%d body=%s", status, replayBody)
	}
}
