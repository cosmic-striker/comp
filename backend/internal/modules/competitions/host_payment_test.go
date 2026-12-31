package competitions

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/ExoQuest/exoquest-competition-backend-go/internal/config"
	"github.com/google/uuid"
)

func TestResolveHostSelectionServerSidePricing(t *testing.T) {
	pool := connectTestCompetitionDB(t)
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	plans, features, err := loadHostPricingData(ctx)
	if err != nil {
		t.Fatalf("load pricing: %v", err)
	}
	if len(plans) == 0 || len(features) == 0 {
		t.Fatalf("expected seeded plans and features, got %d/%d", len(plans), len(features))
	}
	var pro *HostPlan
	for i := range plans {
		if plans[i].Key == "pro" {
			pro = &plans[i]
			break
		}
	}
	if pro == nil || len(pro.IncludedFeatureIDs) == 0 {
		t.Fatalf("expected pro plan with included features")
	}
	includedID := pro.IncludedFeatureIDs[0]
	includedSet := map[string]bool{}
	for _, id := range pro.IncludedFeatureIDs {
		includedSet[id] = true
	}
	var addonID string
	addonPrice := 0
	for _, f := range features {
		if !includedSet[f.ID] {
			addonID = f.ID
			addonPrice = f.PriceCents
			break
		}
	}
	if addonID == "" {
		t.Fatalf("expected at least one optional feature")
	}
	// Passing an included feature and an add-on must only charge the add-on once.
	sel, err := resolveHostSelection(ctx, pro.ID, "", []string{includedID, addonID, addonID})
	if err != nil {
		t.Fatalf("resolve selection: %v", err)
	}
	if sel.TotalPriceCents != pro.PriceCents+addonPrice {
		t.Fatalf("total=%d want %d", sel.TotalPriceCents, pro.PriceCents+addonPrice)
	}
	if sel.Features[0].Included != true {
		t.Fatalf("expected included feature snapshot")
	}
	if _, err := resolveHostSelection(ctx, "", "pro", []string{uuid.NewString()}); err == nil {
		t.Fatalf("expected unknown feature to be rejected")
	}

	inactiveID := uuid.NewString()
	key := "inactive_test_" + uuid.NewString()[:8]
	if _, err := pool.Exec(ctx, `
		INSERT INTO competition.host_features (id, key, name, description, price_cents, active, sort_order)
		VALUES ($1::uuid, $2, 'Inactive test feature', 'test', 500, FALSE, 999)
	`, inactiveID, key); err != nil {
		t.Fatalf("insert inactive feature: %v", err)
	}
	t.Cleanup(func() {
		_, _ = pool.Exec(context.Background(), `DELETE FROM competition.host_features WHERE id = $1::uuid`, inactiveID)
	})
	if _, err := resolveHostSelection(ctx, pro.ID, "", []string{inactiveID}); err == nil {
		t.Fatalf("expected inactive feature to be rejected")
	}

	var custom *HostPlan
	for i := range plans {
		if plans[i].Key == "custom" {
			custom = &plans[i]
		}
	}
	if custom == nil {
		t.Fatalf("expected seeded custom plan")
	}
	if _, err := resolveHostSelection(ctx, custom.ID, "", nil); err == nil {
		t.Fatalf("expected custom plan without features to be rejected")
	}
}

func TestHostPaymentLifecycleAndProtectedQR(t *testing.T) {
	pool := connectTestCompetitionDB(t)
	os.Setenv("JWT_SECRET", "01234567890123456789012345678901")
	config.AppConfig = &config.Config{JWTSecret: "01234567890123456789012345678901"}

	compID, _ := createTestCompetition(t, pool, "pending_approval", "")
	_, _ = pool.Exec(context.Background(), `
		UPDATE competition.competitions
		SET approval_status = 'pending', request_status = 'pending_review', email_verified = TRUE,
		    organizer_email = 'host-payment-test@example.test', host_plan_name = 'Pro', total_price_cents = 1500000
		WHERE id = $1::uuid
	`, compID)
	token, err := signHostToken(compID)
	if err != nil {
		t.Fatalf("sign host token: %v", err)
	}
	otherID, _ := createTestCompetition(t, pool, "pending_approval", "")
	otherToken, _ := signHostToken(otherID)

	app := newPublicTestApp()
	app.Get("/api/competitions/host/requests/:id", GetHostRequestStatus)
	app.Post("/api/competitions/host/requests/:id/payment-submitted", SubmitHostPayment)
	app.Get("/api/competitions/host/requests/:id/payment-qr", GetHostPaymentQR)

	do := func(method, path, tok string) (int, string) {
		req := httptest.NewRequest(method, path, strings.NewReader("{}"))
		req.Header.Set("Content-Type", "application/json")
		if tok != "" {
			req.Header.Set("X-Host-Token", tok)
		}
		resp, err := app.Test(req)
		if err != nil {
			t.Fatalf("%s %s: %v", method, path, err)
		}
		defer resp.Body.Close()
		b, _ := io.ReadAll(resp.Body)
		return resp.StatusCode, string(b)
	}

	if status, _ := do("GET", "/api/competitions/host/requests/"+compID, ""); status != http.StatusUnauthorized {
		t.Fatalf("status without token: %d", status)
	}
	if status, _ := do("GET", "/api/competitions/host/requests/"+compID, otherToken); status != http.StatusForbidden {
		t.Fatalf("status with mismatched token: %d", status)
	}
	if status, _ := do("GET", "/api/competitions/host/requests/"+compID+"/payment-qr", token); status != http.StatusForbidden {
		t.Fatalf("QR before approval should be 403, got %d", status)
	}
	if status, _ := do("POST", "/api/competitions/host/requests/"+compID+"/payment-submitted", token); status != http.StatusConflict {
		t.Fatalf("payment submit before approval should be 409, got %d", status)
	}
	status, body := do("GET", "/api/competitions/host/requests/"+compID, token)
	if status != http.StatusOK || strings.Contains(body, "payment-qr") || strings.Contains(body, "PaymentInstructions\":\"") {
		t.Fatalf("status before approval leaked payment details: %d %s", status, body)
	}
	var statusPayload struct {
		Request HostRequestView `json:"request"`
	}
	if err := json.Unmarshal([]byte(body), &statusPayload); err != nil || statusPayload.Request.RequestStatus != "pending_review" {
		t.Fatalf("unexpected status payload: %s", body)
	}

	if _, err := pool.Exec(context.Background(), `
		UPDATE competition.competitions
		SET approval_status = 'approved', request_status = 'approved_awaiting_payment'
		WHERE id = $1::uuid
	`, compID); err != nil {
		t.Fatalf("approve fixture: %v", err)
	}
	status, body = do("GET", "/api/competitions/host/requests/"+compID, token)
	if status != http.StatusOK {
		t.Fatalf("status after approval: %d %s", status, body)
	}
	if err := json.Unmarshal([]byte(body), &statusPayload); err != nil || statusPayload.Request.RequestStatus != "approved_awaiting_payment" || statusPayload.Request.PaymentQRURL == "" {
		t.Fatalf("payment details not visible after approval: %s", body)
	}
	if status, _ := do("POST", "/api/competitions/host/requests/"+compID+"/payment-submitted", token); status != http.StatusOK {
		t.Fatalf("payment submit failed: %d", status)
	}
	if status, _ := do("POST", "/api/competitions/host/requests/"+compID+"/payment-submitted", token); status != http.StatusConflict {
		t.Fatalf("second payment submit should be 409, got %d", status)
	}
	var dbStatus string
	var submittedAt *time.Time
	if err := pool.QueryRow(context.Background(), `
		SELECT COALESCE(request_status, ''), payment_submitted_at FROM competition.competitions WHERE id = $1::uuid
	`, compID).Scan(&dbStatus, &submittedAt); err != nil {
		t.Fatalf("read submitted state: %v", err)
	}
	if dbStatus != "payment_submitted" || submittedAt == nil {
		t.Fatalf("unexpected db state: status=%q submittedAt=%v", dbStatus, submittedAt)
	}
}
