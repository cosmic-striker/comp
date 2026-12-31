package admin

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
)

func TestConfirmPaymentHostEventTransitionsAndAudit(t *testing.T) {
	pool := connectAuditTestDB(t)
	actorID := uuid.NewString()
	compID, _ := createAuditTestCompetition(t, pool, "pending_approval")
	email := "organizer-host-event@example.test"
	if _, err := pool.Exec(context.Background(), `
		UPDATE competition.competitions
		SET approval_status = 'approved', request_status = 'payment_submitted', email_verified = TRUE,
		    organizer_name = 'Host Event Test', organizer_email = $2, host_plan_name = 'Pro',
		    total_price_cents = 1500000, payment_submitted_at = NOW()
		WHERE id = $1::uuid
	`, compID, email); err != nil {
		t.Fatalf("prepare payment submitted fixture: %v", err)
	}
	t.Cleanup(func() {
		_, _ = pool.Exec(context.Background(), `DELETE FROM competition.organizer_credentials WHERE competition_id = $1::uuid`, compID)
	})
	confirmApp := newAdminActorApp(actorID, "POST", "/api/admin/competitions/:id/confirm-payment", ConfirmHostPayment)
	do := func(app *fiber.App, path, body string) (int, string) {
		req := httptest.NewRequest("POST", path, strings.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		resp, err := app.Test(req)
		if err != nil {
			t.Fatalf("request %s: %v", path, err)
		}
		defer resp.Body.Close()
		b, _ := io.ReadAll(resp.Body)
		return resp.StatusCode, string(b)
	}

	if status, body := do(confirmApp, "/api/admin/competitions/"+compID+"/confirm-payment", "{}"); status != http.StatusOK {
		t.Fatalf("confirm payment: %d %s", status, body)
	}
	if status, _ := do(confirmApp, "/api/admin/competitions/"+compID+"/confirm-payment", "{}"); status != http.StatusConflict {
		t.Fatalf("second confirm should be 409, got %d", status)
	}
	var requestStatus string
	var confirmedAt *time.Time
	if err := pool.QueryRow(context.Background(), `
		SELECT COALESCE(request_status, ''), payment_confirmed_at FROM competition.competitions WHERE id = $1::uuid
	`, compID).Scan(&requestStatus, &confirmedAt); err != nil {
		t.Fatalf("read confirmed state: %v", err)
	}
	if requestStatus != "payment_confirmed" || confirmedAt == nil {
		t.Fatalf("unexpected confirmed state: %q %v", requestStatus, confirmedAt)
	}

	hostEventApp := newAdminActorApp(actorID, "POST", "/api/admin/competitions/:id/host-event", HostEvent)
	if status, body := do(hostEventApp, "/api/admin/competitions/"+compID+"/host-event", "{}"); status != http.StatusOK {
		t.Fatalf("host event: %d %s", status, body)
	}
	var statusValue, approvalValue, liveRequestStatus string
	if err := pool.QueryRow(context.Background(), `
		SELECT status, approval_status, COALESCE(request_status, '') FROM competition.competitions WHERE id = $1::uuid
	`, compID).Scan(&statusValue, &approvalValue, &liveRequestStatus); err != nil {
		t.Fatalf("read live state: %v", err)
	}
	if statusValue != "live" || approvalValue != "approved" || liveRequestStatus != "live" {
		t.Fatalf("unexpected live state: %q %q %q", statusValue, approvalValue, liveRequestStatus)
	}
	var credentialCount int
	if err := pool.QueryRow(context.Background(), `SELECT COUNT(*) FROM competition.organizer_credentials WHERE competition_id = $1::uuid AND status = 'active'`, compID).Scan(&credentialCount); err != nil {
		t.Fatalf("count credentials: %v", err)
	}
	if credentialCount == 0 {
		t.Fatalf("expected organizer credentials at Host event")
	}
	if status, _ := do(hostEventApp, "/api/admin/competitions/"+compID+"/host-event", "{}"); status != http.StatusConflict {
		t.Fatalf("second Host event should be 409, got %d", status)
	}

	rows, err := pool.Query(context.Background(), `
		SELECT action, changed_fields FROM competition.organizer_audit_log
		WHERE competition_id = $1::uuid ORDER BY created_at ASC
	`, compID)
	if err != nil {
		t.Fatalf("read audit rows: %v", err)
	}
	defer rows.Close()
	actions := map[string]map[string]map[string]string{}
	for rows.Next() {
		var action string
		var raw []byte
		if err := rows.Scan(&action, &raw); err != nil {
			t.Fatalf("scan audit: %v", err)
		}
		var changes map[string]map[string]string
		if err := json.Unmarshal(raw, &changes); err != nil {
			t.Fatalf("audit JSON: %v", err)
		}
		actions[action] = changes
	}
	if actions["payment_confirmed"]["requestStatus"]["new"] != "payment_confirmed" {
		t.Fatalf("missing payment_confirmed audit: %v", actions)
	}
	if actions["host_event"]["requestStatus"]["new"] != "live" || actions["host_event"]["status"]["new"] != "live" {
		t.Fatalf("missing host_event audit: %v", actions)
	}
}
