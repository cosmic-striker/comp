package admin

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/ExoQuest/exoquest-competition-config-backend-go/internal/config"
	"github.com/ExoQuest/exoquest-competition-config-backend-go/internal/database"
	"github.com/ExoQuest/exoquest-competition-config-backend-go/internal/mailer"
	"github.com/ExoQuest/exoquest-competition-config-backend-go/internal/models"
	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"golang.org/x/crypto/bcrypt"
)

type AdminHostFeature struct {
	ID          string `json:"id"`
	Key         string `json:"key"`
	Name        string `json:"name"`
	Description string `json:"description"`
	PriceCents  int    `json:"priceCents"`
	Active      bool   `json:"active"`
	SortOrder   int    `json:"sortOrder"`
}

type AdminHostPlan struct {
	ID                 string   `json:"id"`
	Key                string   `json:"key"`
	Name               string   `json:"name"`
	Description        string   `json:"description"`
	PriceCents         int      `json:"priceCents"`
	MaxDurationHours   int      `json:"maxDurationHours"`
	MaxWaves           int      `json:"maxWaves"`
	MaxInstances       int      `json:"maxInstances"`
	MaxTeamSize        int      `json:"maxTeamSize"`
	SubdomainEnabled   bool     `json:"subdomainEnabled"`
	Badge              string   `json:"badge"`
	IsPopular          bool     `json:"isPopular"`
	Active             bool     `json:"active"`
	SortOrder          int      `json:"sortOrder"`
	IncludedFeatureIDs []string `json:"includedFeatureIds"`
}

type hostPaymentSettingsView struct {
	Instructions string     `json:"instructions"`
	HasQR        bool       `json:"hasQr"`
	QRUpdatedAt  *time.Time `json:"qrUpdatedAt"`
}

var hostKeyRe = regexp.MustCompile(`^[a-z0-9][a-z0-9_-]{0,39}$`)

func effectiveAdminRequestStatus(status, approval, requestStatus string) string {
	requestStatus = strings.ToLower(strings.TrimSpace(requestStatus))
	if requestStatus != "" {
		return requestStatus
	}
	status = strings.ToLower(strings.TrimSpace(status))
	approval = strings.ToLower(strings.TrimSpace(approval))
	switch status {
	case "pending_email_verification":
		return "pending_email_verification"
	case "rejected":
		return "rejected"
	case "trashed":
		return "trashed"
	case "pending_approval":
		if approval == "approved" {
			return "live"
		}
		return "pending_review"
	case "active", "live", "published", "registration_open", "ended", "archived":
		if approval == "approved" {
			return "live"
		}
	}
	if approval == "rejected" {
		return "rejected"
	}
	return "pending_review"
}

func hostKeyify(raw, fallbackPrefix string) string {
	var b strings.Builder
	lastUnderscore := false
	for _, r := range strings.ToLower(strings.TrimSpace(raw)) {
		if (r >= 'a' && r <= 'z') || (r >= '0' && r <= '9') {
			b.WriteRune(r)
			lastUnderscore = false
		} else if !lastUnderscore {
			b.WriteByte('_')
			lastUnderscore = true
		}
	}
	key := strings.Trim(b.String(), "_")
	if len(key) > 40 {
		key = strings.Trim(key[:40], "_")
	}
	if key == "" {
		key = fallbackPrefix + "_" + uuid.NewString()[:8]
	}
	return key
}

func validateHostFeatureInput(in *AdminHostFeature) string {
	in.Name = strings.TrimSpace(in.Name)
	in.Description = strings.TrimSpace(in.Description)
	in.Key = strings.TrimSpace(strings.ToLower(in.Key))
	if in.Name == "" || len(in.Name) > 120 {
		return "name is required (max 120 characters)"
	}
	if in.Key == "" {
		in.Key = hostKeyify(in.Name, "feature")
	}
	if !hostKeyRe.MatchString(in.Key) {
		return "key must be lowercase letters, digits, underscores or dashes (max 40)"
	}
	if in.PriceCents < 0 || in.PriceCents > 100000000 {
		return "priceCents is out of range"
	}
	if len(in.Description) > 500 {
		return "description is too long"
	}
	if in.SortOrder < -100000 || in.SortOrder > 100000 {
		return "sortOrder is out of range"
	}
	return ""
}

func validateHostPlanInput(in *AdminHostPlan) string {
	in.Name = strings.TrimSpace(in.Name)
	in.Description = strings.TrimSpace(in.Description)
	in.Badge = strings.TrimSpace(in.Badge)
	in.Key = strings.TrimSpace(strings.ToLower(in.Key))
	if in.Name == "" || len(in.Name) > 120 {
		return "name is required (max 120 characters)"
	}
	if in.Key == "" {
		in.Key = hostKeyify(in.Name, "plan")
	}
	if !hostKeyRe.MatchString(in.Key) {
		return "key must be lowercase letters, digits, underscores or dashes (max 40)"
	}
	if in.PriceCents < 0 || in.PriceCents > 100000000 {
		return "priceCents is out of range"
	}
	if in.MaxDurationHours < 1 || in.MaxDurationHours > 1000 {
		return "maxDurationHours must be between 1 and 1000"
	}
	if in.MaxWaves < 0 || in.MaxWaves > 1000 || in.MaxInstances < 0 || in.MaxInstances > 10000 {
		return "maxWaves or maxInstances is out of range"
	}
	if in.MaxTeamSize < 1 || in.MaxTeamSize > 1000 {
		return "maxTeamSize must be between 1 and 1000"
	}
	if len(in.Description) > 1000 || len(in.Badge) > 40 {
		return "description or badge is too long"
	}
	if in.SortOrder < -100000 || in.SortOrder > 100000 {
		return "sortOrder is out of range"
	}
	return ""
}

func validateIncludedFeatureIDs(ctx context.Context, ids []string) ([]string, error) {
	seen := map[string]bool{}
	out := make([]string, 0, len(ids))
	for _, raw := range ids {
		id := strings.TrimSpace(raw)
		if id == "" || seen[id] {
			continue
		}
		if _, err := uuid.Parse(id); err != nil {
			return nil, errors.New("includedFeatureIds contains an invalid feature id")
		}
		var exists bool
		if err := database.CompPool.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM competition.host_features WHERE id = $1::uuid)`, id).Scan(&exists); err != nil {
			return nil, err
		}
		if !exists {
			return nil, errors.New("includedFeatureIds contains an unknown feature id")
		}
		seen[id] = true
		out = append(out, id)
	}
	return out, nil
}

// GetHostSettings returns all plans, features and payment settings for admin configuration.
// GET /api/admin/host-settings
func GetHostSettings(c *fiber.Ctx) error {
	ctx, cancel := context.WithTimeout(context.Background(), 8*time.Second)
	defer cancel()
	if database.CompPool == nil {
		return c.Status(fiber.StatusServiceUnavailable).JSON(fiber.Map{"message": "Database unavailable"})
	}

	featureRows, err := database.CompPool.Query(ctx, `
		SELECT id::text, key, name, COALESCE(description, ''), price_cents, active, sort_order
		FROM competition.host_features
		ORDER BY sort_order ASC, name ASC
	`)
	if err != nil {
		return serverError(c, "load host features", err)
	}
	defer featureRows.Close()
	features := make([]AdminHostFeature, 0)
	for featureRows.Next() {
		var f AdminHostFeature
		if err := featureRows.Scan(&f.ID, &f.Key, &f.Name, &f.Description, &f.PriceCents, &f.Active, &f.SortOrder); err != nil {
			return serverError(c, "load host features", err)
		}
		features = append(features, f)
	}
	if err := featureRows.Err(); err != nil {
		return serverError(c, "load host features", err)
	}

	planRows, err := database.CompPool.Query(ctx, `
		SELECT id::text, key, name, COALESCE(description, ''), price_cents,
		       max_duration_hours, max_waves, max_instances, max_team_size,
		       subdomain_enabled, COALESCE(badge, ''), is_popular, active, sort_order
		FROM competition.host_plans
		ORDER BY sort_order ASC, name ASC
	`)
	if err != nil {
		return serverError(c, "load host plans", err)
	}
	defer planRows.Close()
	plans := make([]AdminHostPlan, 0)
	planIndex := map[string]int{}
	for planRows.Next() {
		var p AdminHostPlan
		if err := planRows.Scan(&p.ID, &p.Key, &p.Name, &p.Description, &p.PriceCents,
			&p.MaxDurationHours, &p.MaxWaves, &p.MaxInstances, &p.MaxTeamSize,
			&p.SubdomainEnabled, &p.Badge, &p.IsPopular, &p.Active, &p.SortOrder); err != nil {
			return serverError(c, "load host plans", err)
		}
		p.IncludedFeatureIDs = []string{}
		planIndex[p.ID] = len(plans)
		plans = append(plans, p)
	}
	if err := planRows.Err(); err != nil {
		return serverError(c, "load host plans", err)
	}

	linkRows, err := database.CompPool.Query(ctx, `SELECT plan_id::text, feature_id::text FROM competition.host_plan_features`)
	if err != nil {
		return serverError(c, "load host plan features", err)
	}
	defer linkRows.Close()
	for linkRows.Next() {
		var planID, featureID string
		if err := linkRows.Scan(&planID, &featureID); err != nil {
			return serverError(c, "load host plan features", err)
		}
		if idx, ok := planIndex[planID]; ok {
			plans[idx].IncludedFeatureIDs = append(plans[idx].IncludedFeatureIDs, featureID)
		}
	}

	payment := hostPaymentSettingsView{}
	var hasQR bool
	var updatedAt *time.Time
	err = database.CompPool.QueryRow(ctx, `
		SELECT instructions, (qr_filename IS NOT NULL AND qr_filename <> ''), updated_at
		FROM competition.host_payment_settings WHERE id = TRUE
	`).Scan(&payment.Instructions, &hasQR, &updatedAt)
	if err == nil {
		payment.HasQR = hasQR
		payment.QRUpdatedAt = updatedAt
	} else if !errors.Is(err, pgx.ErrNoRows) {
		return serverError(c, "load host payment settings", err)
	}

	return c.JSON(fiber.Map{"plans": plans, "features": features, "payment": payment})
}

// CreateHostFeature adds a priced host feature.
// POST /api/admin/host-features
func CreateHostFeature(c *fiber.Ctx) error {
	var in AdminHostFeature
	if err := c.BodyParser(&in); err != nil {
		return badRequest(c, "Invalid request body")
	}
	if msg := validateHostFeatureInput(&in); msg != "" {
		return badRequest(c, msg)
	}
	ctx, cancel := context.WithTimeout(context.Background(), 8*time.Second)
	defer cancel()
	var id string
	err := database.CompPool.QueryRow(ctx, `
		INSERT INTO competition.host_features (key, name, description, price_cents, active, sort_order)
		VALUES ($1, $2, $3, $4, $5, $6)
		RETURNING id::text
	`, in.Key, in.Name, in.Description, in.PriceCents, in.Active, in.SortOrder).Scan(&id)
	if err != nil {
		if uniqueViolation(err) {
			return c.Status(fiber.StatusConflict).JSON(fiber.Map{"message": "A feature with this key already exists"})
		}
		return serverError(c, "create host feature", err)
	}
	in.ID = id
	return c.Status(fiber.StatusCreated).JSON(fiber.Map{"message": "Feature created", "feature": in})
}

// UpdateHostFeature edits or deactivates a host feature.
// PUT /api/admin/host-features/:id
func UpdateHostFeature(c *fiber.Ctx) error {
	var in AdminHostFeature
	if err := c.BodyParser(&in); err != nil {
		return badRequest(c, "Invalid request body")
	}
	if msg := validateHostFeatureInput(&in); msg != "" {
		return badRequest(c, msg)
	}
	ctx, cancel := context.WithTimeout(context.Background(), 8*time.Second)
	defer cancel()
	tag, err := database.CompPool.Exec(ctx, `
		UPDATE competition.host_features
		SET key = $2, name = $3, description = $4, price_cents = $5, active = $6,
		    sort_order = $7, updated_at = NOW()
		WHERE id::text = $1
	`, c.Params("id"), in.Key, in.Name, in.Description, in.PriceCents, in.Active, in.SortOrder)
	if err != nil {
		if uniqueViolation(err) {
			return c.Status(fiber.StatusConflict).JSON(fiber.Map{"message": "A feature with this key already exists"})
		}
		return serverError(c, "update host feature", err)
	}
	if tag.RowsAffected() == 0 {
		return c.Status(fiber.StatusNotFound).JSON(fiber.Map{"message": "Feature not found"})
	}
	return c.JSON(fiber.Map{"message": "Feature updated"})
}

// CreateHostPlan adds a standard or custom host plan.
// POST /api/admin/host-plans
func CreateHostPlan(c *fiber.Ctx) error {
	var in AdminHostPlan
	if err := c.BodyParser(&in); err != nil {
		return badRequest(c, "Invalid request body")
	}
	if msg := validateHostPlanInput(&in); msg != "" {
		return badRequest(c, msg)
	}
	ctx, cancel := context.WithTimeout(context.Background(), 8*time.Second)
	defer cancel()
	included, err := validateIncludedFeatureIDs(ctx, in.IncludedFeatureIDs)
	if err != nil {
		return badRequest(c, err.Error())
	}
	tx, err := database.CompPool.Begin(ctx)
	if err != nil {
		return serverError(c, "create host plan", err)
	}
	defer tx.Rollback(ctx)
	var id string
	err = tx.QueryRow(ctx, `
		INSERT INTO competition.host_plans (
			key, name, description, price_cents, max_duration_hours, max_waves, max_instances,
			max_team_size, subdomain_enabled, badge, is_popular, active, sort_order
		) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
		RETURNING id::text
	`, in.Key, in.Name, in.Description, in.PriceCents, in.MaxDurationHours, in.MaxWaves, in.MaxInstances,
		in.MaxTeamSize, in.SubdomainEnabled, in.Badge, in.IsPopular, in.Active, in.SortOrder).Scan(&id)
	if err != nil {
		if uniqueViolation(err) {
			return c.Status(fiber.StatusConflict).JSON(fiber.Map{"message": "A plan with this key already exists"})
		}
		return serverError(c, "create host plan", err)
	}
	for _, featureID := range included {
		if _, err := tx.Exec(ctx, `INSERT INTO competition.host_plan_features (plan_id, feature_id) VALUES ($1::uuid, $2::uuid)`, id, featureID); err != nil {
			return serverError(c, "create host plan features", err)
		}
	}
	if err := tx.Commit(ctx); err != nil {
		return serverError(c, "create host plan", err)
	}
	in.ID = id
	in.IncludedFeatureIDs = included
	return c.Status(fiber.StatusCreated).JSON(fiber.Map{"message": "Plan created", "plan": in})
}

// UpdateHostPlan edits or deactivates a host plan.
// PUT /api/admin/host-plans/:id
func UpdateHostPlan(c *fiber.Ctx) error {
	var in AdminHostPlan
	if err := c.BodyParser(&in); err != nil {
		return badRequest(c, "Invalid request body")
	}
	if msg := validateHostPlanInput(&in); msg != "" {
		return badRequest(c, msg)
	}
	ctx, cancel := context.WithTimeout(context.Background(), 8*time.Second)
	defer cancel()
	included, err := validateIncludedFeatureIDs(ctx, in.IncludedFeatureIDs)
	if err != nil {
		return badRequest(c, err.Error())
	}
	tx, err := database.CompPool.Begin(ctx)
	if err != nil {
		return serverError(c, "update host plan", err)
	}
	defer tx.Rollback(ctx)
	tag, err := tx.Exec(ctx, `
		UPDATE competition.host_plans
		SET key = $2, name = $3, description = $4, price_cents = $5, max_duration_hours = $6,
		    max_waves = $7, max_instances = $8, max_team_size = $9, subdomain_enabled = $10,
		    badge = $11, is_popular = $12, active = $13, sort_order = $14, updated_at = NOW()
		WHERE id::text = $1
	`, c.Params("id"), in.Key, in.Name, in.Description, in.PriceCents, in.MaxDurationHours,
		in.MaxWaves, in.MaxInstances, in.MaxTeamSize, in.SubdomainEnabled, in.Badge, in.IsPopular,
		in.Active, in.SortOrder)
	if err != nil {
		if uniqueViolation(err) {
			return c.Status(fiber.StatusConflict).JSON(fiber.Map{"message": "A plan with this key already exists"})
		}
		return serverError(c, "update host plan", err)
	}
	if tag.RowsAffected() == 0 {
		return c.Status(fiber.StatusNotFound).JSON(fiber.Map{"message": "Plan not found"})
	}
	if _, err := tx.Exec(ctx, `DELETE FROM competition.host_plan_features WHERE plan_id = $1::uuid`, c.Params("id")); err != nil {
		return serverError(c, "update host plan features", err)
	}
	for _, featureID := range included {
		if _, err := tx.Exec(ctx, `INSERT INTO competition.host_plan_features (plan_id, feature_id) VALUES ($1::uuid, $2::uuid)`, c.Params("id"), featureID); err != nil {
			return serverError(c, "update host plan features", err)
		}
	}
	if err := tx.Commit(ctx); err != nil {
		return serverError(c, "update host plan", err)
	}
	return c.JSON(fiber.Map{"message": "Plan updated"})
}

// UpdateHostPaymentSettings stores payment instructions shown after approval.
// PUT /api/admin/host-payment-settings
func UpdateHostPaymentSettings(c *fiber.Ctx) error {
	var body struct {
		Instructions string `json:"instructions"`
	}
	if err := c.BodyParser(&body); err != nil {
		return badRequest(c, "Invalid request body")
	}
	instructions := strings.TrimSpace(body.Instructions)
	if len(instructions) > 4000 {
		return badRequest(c, "instructions must be at most 4000 characters")
	}
	actorID, _ := adminActorID(c)
	ctx, cancel := context.WithTimeout(context.Background(), 8*time.Second)
	defer cancel()
	if _, err := database.CompPool.Exec(ctx, `
		INSERT INTO competition.host_payment_settings (id, instructions, updated_by, updated_at)
		VALUES (TRUE, $1, NULLIF($2, '')::uuid, NOW())
		ON CONFLICT (id) DO UPDATE SET instructions = EXCLUDED.instructions,
		    updated_by = EXCLUDED.updated_by, updated_at = NOW()
	`, instructions, actorID); err != nil {
		return serverError(c, "save payment settings", err)
	}
	return c.JSON(fiber.Map{"message": "Payment instructions updated", "instructions": instructions})
}

func validateHostPaymentQR(filename string, data []byte, maxSize int64) (string, string, error) {
	if len(data) == 0 {
		return "", "", errors.New("uploaded QR image is empty")
	}
	if maxSize > 0 && int64(len(data)) > maxSize {
		return "", "", errors.New("QR image exceeds the maximum allowed size")
	}
	ext := strings.ToLower(filepath.Ext(filename))
	var expectedMIME string
	switch ext {
	case ".png":
		expectedMIME = "image/png"
	case ".jpg", ".jpeg":
		expectedMIME = "image/jpeg"
	case ".webp":
		expectedMIME = "image/webp"
	default:
		return "", "", errors.New("only PNG, JPEG and WebP QR images are allowed")
	}
	sniffed := strings.ToLower(http.DetectContentType(data[:minInt(len(data), 512)]))
	trimmed := strings.ToLower(strings.TrimSpace(string(data)))
	if strings.Contains(sniffed, "html") || strings.Contains(sniffed, "svg") || strings.Contains(sniffed, "xml") ||
		strings.HasPrefix(trimmed, "<svg") || strings.HasPrefix(trimmed, "<html") ||
		strings.HasPrefix(trimmed, "<!doctype html") || strings.Contains(trimmed, "xmlns=\"http://www.w3.org/2000/svg\"") {
		return "", "", errors.New("security violation: HTML, XML and SVG images are not allowed")
	}
	switch ext {
	case ".png":
		if len(data) < 8 || !bytes.Equal(data[:8], []byte{0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A}) {
			return "", "", errors.New("invalid PNG image: missing PNG magic header")
		}
	case ".jpg", ".jpeg":
		if len(data) < 3 || data[0] != 0xFF || data[1] != 0xD8 || data[2] != 0xFF {
			return "", "", errors.New("invalid JPEG image: missing JPEG magic header")
		}
	case ".webp":
		if len(data) < 12 || string(data[:4]) != "RIFF" || string(data[8:12]) != "WEBP" {
			return "", "", errors.New("invalid WebP image: missing WebP magic header")
		}
	}
	if ext == ".jpeg" {
		ext = ".jpg"
	}
	return expectedMIME, ext, nil
}

func minInt(a, b int) int {
	if a < b {
		return a
	}
	return b
}

// UploadHostPaymentQR stores a validated payment QR outside public static storage.
// POST /api/admin/host-payment-qr (multipart file)
func UploadHostPaymentQR(c *fiber.Ctx) error {
	file, err := c.FormFile("file")
	if err != nil {
		file, err = c.FormFile("qr")
	}
	if err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "No QR image uploaded"})
	}
	const maxQRBytes = 5 * 1024 * 1024
	if file.Size > maxQRBytes {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "QR image exceeds maximum size of 5 MB"})
	}
	src, err := file.Open()
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Failed to read uploaded QR image"})
	}
	defer src.Close()
	data, err := io.ReadAll(io.LimitReader(src, maxQRBytes+1))
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Failed to read uploaded QR image"})
	}
	contentType, ext, err := validateHostPaymentQR(file.Filename, data, maxQRBytes)
	if err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": err.Error()})
	}
	actorID, _ := adminActorID(c)
	filename := "payment-qr-" + uuid.NewString()[:8] + "." + ext
	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()
	tx, err := database.CompPool.Begin(ctx)
	if err != nil {
		return serverError(c, "store payment QR", err)
	}
	defer tx.Rollback(ctx)
	if _, err := tx.Exec(ctx, `
		INSERT INTO competition.media_uploads (filename, content_type, size_bytes, data, kind, uploaded_by)
		VALUES ($1, $2, $3, $4, 'host_payment_qr', NULLIF($5, '')::uuid)
	`, filename, contentType, len(data), data, actorID); err != nil {
		return serverError(c, "store payment QR", err)
	}
	var updatedAt time.Time
	err = tx.QueryRow(ctx, `
		INSERT INTO competition.host_payment_settings (id, qr_filename, updated_by, updated_at)
		VALUES (TRUE, $1, NULLIF($2, '')::uuid, NOW())
		ON CONFLICT (id) DO UPDATE SET qr_filename = EXCLUDED.qr_filename,
		    updated_by = EXCLUDED.updated_by, updated_at = NOW()
		RETURNING updated_at
	`, filename, actorID).Scan(&updatedAt)
	if err != nil {
		return serverError(c, "store payment QR", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return serverError(c, "store payment QR", err)
	}
	return c.JSON(fiber.Map{"message": "Payment QR uploaded", "hasQr": true, "qrUpdatedAt": updatedAt})
}

// GetAdminHostPaymentQR returns the configured QR image to a platform administrator.
// GET /api/admin/host-payment-qr
func GetAdminHostPaymentQR(c *fiber.Ctx) error {
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	var filename *string
	err := database.CompPool.QueryRow(ctx, `SELECT qr_filename FROM competition.host_payment_settings WHERE id = TRUE`).Scan(&filename)
	if err != nil || filename == nil || strings.TrimSpace(*filename) == "" {
		return c.Status(fiber.StatusNotFound).JSON(fiber.Map{"message": "Payment QR is not configured"})
	}
	var data []byte
	if err := database.CompPool.QueryRow(ctx, `SELECT data FROM competition.media_uploads WHERE filename = $1 AND kind = 'host_payment_qr'`, *filename).Scan(&data); err != nil {
		return c.Status(fiber.StatusNotFound).JSON(fiber.Map{"message": "Payment QR is not configured"})
	}
	safeMime, ext, err := validateHostPaymentQR("qr."+strings.TrimPrefix(filepath.Ext(*filename), "."), data, 5*1024*1024)
	if err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "Stored payment QR is invalid"})
	}
	c.Set("X-Content-Type-Options", "nosniff")
	c.Set("Content-Type", safeMime)
	c.Set("Content-Disposition", fmt.Sprintf("inline; filename=\"payment-qr.%s\"", ext))
	c.Set("Cache-Control", "private, no-store")
	return c.Send(data)
}

func insertHostAudit(ctx context.Context, tx pgx.Tx, c *fiber.Ctx, actorID, competitionID, action string, changes map[string]map[string]string) error {
	changesJSON, err := json.Marshal(changes)
	if err != nil {
		return err
	}
	_, err = tx.Exec(ctx, `
		INSERT INTO competition.organizer_audit_log
			(organizer_id, actor_admin_id, competition_id, action, target_type, target_id, ip, user_agent, changed_fields)
		VALUES (NULL, $1::uuid, $2::uuid, $3, 'competition', $2::uuid::text, $4, $5, $6::jsonb)
	`, actorID, competitionID, action, c.IP(), c.Get("User-Agent"), string(changesJSON))
	return err
}

// ConfirmHostPayment confirms a submitted payment and advances the request.
// POST /api/admin/competitions/:id/confirm-payment
func ConfirmHostPayment(c *fiber.Ctx) error {
	actorID, ok := adminActorID(c)
	if !ok {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"message": "Authentication required"})
	}
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	tx, err := database.CompPool.Begin(ctx)
	if err != nil {
		return serverError(c, "confirm payment", err)
	}
	defer tx.Rollback(ctx)

	var compID, title, status, approval, requestStatus, legacyStatus string
	err = tx.QueryRow(ctx, `
		SELECT id::text, title, status, COALESCE(approval_status, 'pending'),
		       COALESCE(request_status, ''), COALESCE(request_status, '')
		FROM competition.competitions
		WHERE (id::text = $1 OR slug = $1) AND status <> 'trashed'
		FOR UPDATE
	`, c.Params("id")).Scan(&compID, &title, &status, &approval, &requestStatus, &legacyStatus)
	if errors.Is(err, pgx.ErrNoRows) {
		return c.Status(fiber.StatusNotFound).JSON(fiber.Map{"message": "Competition request not found"})
	}
	if err != nil {
		return serverError(c, "confirm payment", err)
	}
	current := effectiveAdminRequestStatus(status, approval, requestStatus)
	if current == "pending_email_verification" {
		return c.Status(fiber.StatusConflict).JSON(fiber.Map{"message": "The organizer has not verified their email yet"})
	}
	if current != "payment_submitted" {
		return c.Status(fiber.StatusConflict).JSON(fiber.Map{"message": "Payment must be submitted by the host before it can be confirmed"})
	}
	if _, err := tx.Exec(ctx, `
		UPDATE competition.competitions
		SET request_status = 'payment_confirmed', approval_status = 'approved',
		    payment_confirmed_at = NOW(), updated_at = NOW()
		WHERE id = $1::uuid
	`, compID); err != nil {
		return serverError(c, "confirm payment", err)
	}
	if err := insertHostAudit(ctx, tx, c, actorID, compID, "payment_confirmed", map[string]map[string]string{
		"requestStatus": {"old": "payment_submitted", "new": "payment_confirmed"},
	}); err != nil {
		return serverError(c, "record payment confirmation audit", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return serverError(c, "confirm payment", err)
	}
	return c.JSON(fiber.Map{
		"message":       "Payment confirmed. You can now use Host event to launch the competition.",
		"requestStatus": "payment_confirmed",
		"competition":   fiber.Map{"id": compID, "title": title, "requestStatus": "payment_confirmed"},
	})
}

// HostEvent launches a payment-confirmed request: it becomes live and organizer credentials are issued.
// POST /api/admin/competitions/:id/host-event
func HostEvent(c *fiber.Ctx) error {
	var req struct {
		Username string `json:"username"`
		Password string `json:"password"`
	}
	_ = c.BodyParser(&req)
	actorID, ok := adminActorID(c)
	if !ok {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"message": "Authentication required"})
	}
	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()
	tx, err := database.CompPool.Begin(ctx)
	if err != nil {
		return serverError(c, "host event", err)
	}
	defer tx.Rollback(ctx)

	var comp models.Competition
	var status, approval, requestStatus string
	err = tx.QueryRow(ctx, `
		SELECT id::text, title, slug, COALESCE(plan, 'pro'), status, COALESCE(approval_status, 'pending'),
		       COALESCE(request_status, ''), COALESCE(organizer_name, ''), COALESCE(organizer_email, ''),
		       COALESCE(warden_email, ''), starts_at, ends_at
		FROM competition.competitions
		WHERE (id::text = $1 OR slug = $1) AND status <> 'trashed'
		FOR UPDATE
	`, c.Params("id")).Scan(&comp.ID, &comp.Title, &comp.Slug, &comp.Plan, &status, &approval,
		&requestStatus, &comp.OrganizerName, &comp.OrganizerEmail, &comp.WardenEmail, &comp.StartTime, &comp.EndTime)
	if errors.Is(err, pgx.ErrNoRows) {
		return c.Status(fiber.StatusNotFound).JSON(fiber.Map{"message": "Competition request not found"})
	}
	if err != nil {
		return serverError(c, "host event", err)
	}
	current := effectiveAdminRequestStatus(status, approval, requestStatus)
	if current == "pending_email_verification" {
		return c.Status(fiber.StatusConflict).JSON(fiber.Map{"message": "The organizer has not verified their email yet"})
	}
	if current != "payment_confirmed" {
		return c.Status(fiber.StatusConflict).JSON(fiber.Map{"message": "Payment must be confirmed before Host event can launch the competition"})
	}
	organizerEmail := strings.TrimSpace(comp.OrganizerEmail)
	if organizerEmail == "" {
		organizerEmail = strings.TrimSpace(comp.WardenEmail)
	}
	if organizerEmail == "" {
		return badRequest(c, "This request has no organizer email to send credentials to")
	}
	username := strings.TrimSpace(req.Username)
	if username == "" {
		username = strings.Trim(nonSlug.ReplaceAllString(strings.ToLower(comp.OrganizerName), "_"), "_")
	}
	if username == "" {
		username = "organizer_" + comp.Slug
	}
	if len(username) > 64 {
		username = username[:64]
	}
	if !usernameRe.MatchString(username) {
		return badRequest(c, "username must be 3-64 characters: letters, digits, . _ -")
	}
	password := strings.TrimSpace(req.Password)
	if password == "" {
		if password, err = randomPassword(); err != nil {
			return serverError(c, "host event", err)
		}
	} else if len(password) < 12 || len(password) > 72 {
		return badRequest(c, "password must be 12-72 characters")
	}
	hashed, err := bcrypt.GenerateFromPassword([]byte(password), bcrypt.DefaultCost)
	if err != nil {
		return serverError(c, "host event", err)
	}
	oneTimeToken := uuid.NewString()
	if _, err := tx.Exec(ctx, `
		UPDATE competition.competitions
		SET status = 'live', approval_status = 'approved', request_status = 'live',
		    rejection_reason = '', warden_email = $2, updated_at = NOW()
		WHERE id = $1::uuid
	`, comp.ID, organizerEmail); err != nil {
		return serverError(c, "host event", err)
	}
	tag, err := tx.Exec(ctx, `
		UPDATE competition.organizer_credentials
		SET email = $3, password_hash = $4, one_time_login_token = $5, token_expires_at = NOW() + INTERVAL '7 days',
		    status = 'active', must_change_password = TRUE, updated_at = NOW()
		WHERE competition_id = $1::uuid AND username = $2
	`, comp.ID, username, organizerEmail, string(hashed), oneTimeToken)
	if err == nil && tag.RowsAffected() == 0 {
		_, err = tx.Exec(ctx, `
			INSERT INTO competition.organizer_credentials (competition_id, username, email, password_hash, role,
			                                               one_time_login_token, token_expires_at, status, must_change_password)
			VALUES ($1::uuid, $2, $3, $4, 'organizer', $5, NOW() + INTERVAL '7 days', 'active', TRUE)
		`, comp.ID, username, organizerEmail, string(hashed), oneTimeToken)
	}
	if err != nil {
		return serverError(c, "host event", err)
	}
	if err := insertHostAudit(ctx, tx, c, actorID, comp.ID, "host_event", map[string]map[string]string{
		"requestStatus": {"old": "payment_confirmed", "new": "live"},
		"status":        {"old": status, "new": "live"},
	}); err != nil {
		return serverError(c, "record host event audit", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return serverError(c, "host event", err)
	}

	comp.Status, comp.ApprovalStatus, comp.WardenEmail = "live", "approved", organizerEmail
	mailer.SendCompetitionApprovedOrganizerNotification(&comp, organizerEmail, username, password, oneTimeToken)
	return c.JSON(fiber.Map{
		"message":       "Host event completed: competition is now live and Organizer credentials dispatched",
		"requestStatus": "live",
		"competition":   fiber.Map{"id": comp.ID, "slug": comp.Slug, "title": comp.Title, "status": "live", "approvalStatus": "approved", "requestStatus": "live"},
		"username":      username,
	})
}

func adminHostToken(compID string) (string, error) {
	var secret []byte
	if config.AppConfig != nil && len(config.AppConfig.JWTSecret) >= 32 {
		secret = []byte(config.AppConfig.JWTSecret)
	} else {
		secret = []byte(os.Getenv("JWT_SECRET"))
	}
	if len(secret) < 32 {
		return "", errors.New("host token signing secret unavailable")
	}
	payload := compID + "|" + strconv.FormatInt(time.Now().Add(30*24*time.Hour).Unix(), 10)
	mac := hmac.New(sha256.New, secret)
	mac.Write([]byte(payload))
	return base64.RawURLEncoding.EncodeToString([]byte(payload)) + "." + base64.RawURLEncoding.EncodeToString(mac.Sum(nil)), nil
}

func adminHostURL(compID string) string {
	mainURL := strings.TrimRight(os.Getenv("MAIN_SITE_URL"), "/")
	if mainURL == "" {
		mainURL = "http://localhost:3002"
	}
	token, err := adminHostToken(compID)
	if err != nil {
		return mainURL + "/host?request=" + compID
	}
	return mainURL + "/host?request=" + compID + "#hostToken=" + token
}
