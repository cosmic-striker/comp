package admin

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/ExoQuest/exoquest-competition-config-backend-go/internal/config"
	"github.com/ExoQuest/exoquest-competition-config-backend-go/internal/database"
	"github.com/ExoQuest/exoquest-competition-config-backend-go/internal/models"
	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
)

const auditTestSecret = "01234567890123456789012345678901"

func connectAuditTestDB(t *testing.T) *pgxpool.Pool {
	t.Helper()
	if os.Getenv("COMPETITION_DATABASE_URL") == "" {
		_ = os.Setenv("COMPETITION_DATABASE_URL", "postgresql://exoquest_comp_admin:comp_secret_password@127.0.0.1:5433/exoquest_competition?sslmode=disable")
	}
	if os.Getenv("JWT_SECRET") == "" {
		_ = os.Setenv("JWT_SECRET", auditTestSecret)
	}
	if os.Getenv("JWT_REFRESH_SECRET") == "" {
		_ = os.Setenv("JWT_REFRESH_SECRET", auditTestSecret)
	}
	cfg := config.LoadConfig()
	cfg.JWTSecret = auditTestSecret
	cfg.JWTRefreshSecret = auditTestSecret
	config.AppConfig = cfg
	if database.CompPool != nil {
		database.ClosePostgres()
		database.CompPool = nil
	}
	pool, err := database.ConnectPostgres(cfg)
	if err != nil {
		t.Skipf("admin audit/reject test database unavailable: %v", err)
	}
	t.Cleanup(func() {
		database.ClosePostgres()
		database.CompPool = nil
	})
	return pool
}

func createAuditTestCompetition(t *testing.T, pool *pgxpool.Pool, status string) (string, string) {
	t.Helper()
	id := uuid.NewString()
	slug := "admin-audit-" + uuid.NewString()[:8]
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	_, err := pool.Exec(ctx, `
		INSERT INTO competition.competitions (
			id, title, slug, primary_domain, starts_at, ends_at, status, approval_status, plan,
			email_verified, participation_mode, description, warden_email
		) VALUES ($1, $2, $3, $4, NOW() + interval '1 day', NOW() + interval '2 days', $5, 'pending', 'pro',
			true, 'team', 'Original description', $6)
	`, id, "Audit Test "+slug, slug, slug+".example.test", status, "organizer-"+slug+"@example.test")
	if err != nil {
		t.Fatalf("create audit test competition: %v", err)
	}
	t.Cleanup(func() {
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		_, _ = pool.Exec(ctx, `DELETE FROM competition.organizer_audit_log WHERE competition_id = $1::uuid OR target_id = $2`, id, id)
		_, _ = pool.Exec(ctx, `DELETE FROM competition.competitions WHERE id = $1::uuid`, id)
	})
	return id, slug
}

func newAdminActorApp(actorID string, method, route string, handler fiber.Handler) *fiber.App {
	app := fiber.New()
	app.Use(func(c *fiber.Ctx) error {
		c.Locals("userId", actorID)
		c.Locals("username", "audit-admin")
		c.Locals("role", "admin")
		return c.Next()
	})
	app.Add(method, route, handler)
	return app
}

func TestAdminUpdateCompetitionRecordsAudit(t *testing.T) {
	pool := connectAuditTestDB(t)
	actorID := uuid.NewString()
	compID, slug := createAuditTestCompetition(t, pool, "pending_approval")
	app := newAdminActorApp(actorID, "PATCH", "/api/admin/competitions/:id", UpdateCompetition)

	req := httptest.NewRequest("PATCH", "/api/admin/competitions/"+compID, strings.NewReader(`{"title":"Audited title","description":"Audited description"}`))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("User-Agent", "admin-audit-test")
	resp, err := app.Test(req)
	if err != nil {
		t.Fatalf("update request failed: %v", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != fiber.StatusOK {
		body, _ := io.ReadAll(resp.Body)
		t.Fatalf("expected 200, got %d body=%s", resp.StatusCode, string(body))
	}

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	var organizerID, auditActor, auditComp, action, targetType, targetID, userAgent string
	var changedRaw []byte
	err = pool.QueryRow(ctx, `
		SELECT COALESCE(organizer_id::text, ''), COALESCE(actor_admin_id::text, ''),
		       COALESCE(competition_id::text, ''), action, target_type, target_id, user_agent, changed_fields
		FROM competition.organizer_audit_log
		WHERE competition_id = $1::uuid
		ORDER BY created_at DESC LIMIT 1
	`, compID).Scan(&organizerID, &auditActor, &auditComp, &action, &targetType, &targetID, &userAgent, &changedRaw)
	if err != nil {
		t.Fatalf("audit row missing: %v", err)
	}
	if organizerID != "" || auditActor != actorID || auditComp != compID || action != "admin_edit" ||
		targetType != "competition" || targetID != compID || userAgent != "admin-audit-test" {
		t.Fatalf("unexpected audit row organizer=%q actor=%q comp=%q action=%q target=%q/%q ua=%q",
			organizerID, auditActor, auditComp, action, targetType, targetID, userAgent)
	}
	var changes map[string]map[string]string
	if err := json.Unmarshal(changedRaw, &changes); err != nil {
		t.Fatalf("invalid changed_fields JSON: %v", err)
	}
	if changes["title"]["old"] != "Audit Test "+slug || changes["title"]["new"] != "Audited title" ||
		changes["description"]["old"] != "Original description" ||
		changes["description"]["new"] != "Audited description" {
		t.Fatalf("unexpected changed fields: %s", string(changedRaw))
	}
	var title, description string
	if err := pool.QueryRow(ctx, `SELECT title, COALESCE(description, '') FROM competition.competitions WHERE id = $1::uuid`, compID).Scan(&title, &description); err != nil {
		t.Fatalf("read updated competition: %v", err)
	}
	if title != "Audited title" || description != "Audited description" {
		t.Fatalf("competition not updated title=%q description=%q", title, description)
	}
}

func TestAdminRejectCompetitionRecordsModerationAndSendsEmail(t *testing.T) {
	pool := connectAuditTestDB(t)
	actorID := uuid.NewString()
	compID, _ := createAuditTestCompetition(t, pool, "pending_approval")
	originalSender := sendRejectionEmail
	t.Cleanup(func() { sendRejectionEmail = originalSender })
	var sentTo, sentReason, sentTitle string
	sendRejectionEmail = func(comp *models.Competition, reason string) error {
		sentTo, sentReason, sentTitle = comp.OrganizerEmail, reason, comp.Title
		return nil
	}
	app := newAdminActorApp(actorID, "POST", "/api/admin/competitions/:id/reject", RejectCompetition)

	req := httptest.NewRequest("POST", "/api/admin/competitions/"+compID+"/reject", strings.NewReader(`{"reason":"Rules do not meet requirements"}`))
	req.Header.Set("Content-Type", "application/json")
	resp, err := app.Test(req)
	if err != nil {
		t.Fatalf("reject request failed: %v", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != fiber.StatusOK {
		body, _ := io.ReadAll(resp.Body)
		t.Fatalf("expected 200, got %d body=%s", resp.StatusCode, string(body))
	}
	if sentTo == "" || sentReason != "Rules do not meet requirements" || !strings.HasPrefix(sentTitle, "Audit Test ") {
		t.Fatalf("unexpected rejection email to=%q reason=%q title=%q", sentTo, sentReason, sentTitle)
	}

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	var status, approval, reason string
	if err := pool.QueryRow(ctx, `
		SELECT status, approval_status, COALESCE(rejection_reason, '') FROM competition.competitions WHERE id = $1::uuid
	`, compID).Scan(&status, &approval, &reason); err != nil {
		t.Fatalf("read rejected competition: %v", err)
	}
	if status != "rejected" || approval != "rejected" || reason != "Rules do not meet requirements" {
		t.Fatalf("unexpected rejected state status=%q approval=%q reason=%q", status, approval, reason)
	}
	var registrationID, actionType, actionReason, createdBy string
	err = pool.QueryRow(ctx, `
		SELECT COALESCE(registration_id::text, ''), action_type, reason, created_by::text
		FROM competition.moderation_actions
		WHERE competition_id = $1::uuid
		ORDER BY created_at DESC LIMIT 1
	`, compID).Scan(&registrationID, &actionType, &actionReason, &createdBy)
	if err != nil {
		t.Fatalf("moderation action missing: %v", err)
	}
	if registrationID != "" || actionType != "reject" || actionReason != "Rules do not meet requirements" || createdBy != actorID {
		t.Fatalf("unexpected moderation row registration=%q type=%q reason=%q created_by=%q",
			registrationID, actionType, actionReason, createdBy)
	}
}

func TestAdminRejectCompetitionEmailFailureRollsBack(t *testing.T) {
	pool := connectAuditTestDB(t)
	actorID := uuid.NewString()
	compID, _ := createAuditTestCompetition(t, pool, "pending_approval")
	originalSender := sendRejectionEmail
	t.Cleanup(func() { sendRejectionEmail = originalSender })
	sendRejectionEmail = func(comp *models.Competition, reason string) error {
		return errors.New("smtp unavailable")
	}
	app := newAdminActorApp(actorID, "POST", "/api/admin/competitions/:id/reject", RejectCompetition)

	req := httptest.NewRequest("POST", "/api/admin/competitions/"+compID+"/reject", strings.NewReader(`{"reason":"Rejected after review"}`))
	req.Header.Set("Content-Type", "application/json")
	resp, err := app.Test(req)
	if err != nil {
		t.Fatalf("reject request failed: %v", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != fiber.StatusBadGateway {
		body, _ := io.ReadAll(resp.Body)
		t.Fatalf("expected 502, got %d body=%s", resp.StatusCode, string(body))
	}

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	var status, approval, reason string
	if err := pool.QueryRow(ctx, `
		SELECT status, approval_status, COALESCE(rejection_reason, '') FROM competition.competitions WHERE id = $1::uuid
	`, compID).Scan(&status, &approval, &reason); err != nil {
		t.Fatalf("read competition after failed email: %v", err)
	}
	if status != "pending_approval" || approval != "pending" || reason != "" {
		t.Fatalf("rejection was not rolled back status=%q approval=%q reason=%q", status, approval, reason)
	}
	var count int
	if err := pool.QueryRow(ctx, `SELECT COUNT(*) FROM competition.moderation_actions WHERE competition_id = $1::uuid`, compID).Scan(&count); err != nil {
		t.Fatalf("count moderation actions: %v", err)
	}
	if count != 0 {
		t.Fatalf("moderation action was not rolled back, count=%d", count)
	}
}
