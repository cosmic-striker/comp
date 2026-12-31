package competitions

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"strconv"
	"strings"
	"time"

	"github.com/ExoQuest/exoquest-competition-backend-go/internal/config"
	"github.com/ExoQuest/exoquest-competition-backend-go/internal/database"
	"github.com/gofiber/fiber/v2"
	"github.com/jackc/pgx/v5"
)

const hostTokenTTL = 30 * 24 * time.Hour

type HostFeature struct {
	ID          string `json:"id"`
	Key         string `json:"key"`
	Name        string `json:"name"`
	Description string `json:"description"`
	PriceCents  int    `json:"priceCents"`
	Active      bool   `json:"active"`
	SortOrder   int    `json:"sortOrder"`
}

type HostPlan struct {
	ID                 string        `json:"id"`
	Key                string        `json:"key"`
	Name               string        `json:"name"`
	Description        string        `json:"description"`
	PriceCents         int           `json:"priceCents"`
	MaxDurationHours   int           `json:"maxDurationHours"`
	MaxWaves           int           `json:"maxWaves"`
	MaxInstances       int           `json:"maxInstances"`
	MaxTeamSize        int           `json:"maxTeamSize"`
	SubdomainEnabled   bool          `json:"subdomainEnabled"`
	Badge              string        `json:"badge"`
	IsPopular          bool          `json:"isPopular"`
	Active             bool          `json:"active"`
	SortOrder          int           `json:"sortOrder"`
	IncludedFeatureIDs []string      `json:"includedFeatureIds"`
	IncludedFeatures   []HostFeature `json:"includedFeatures"`
}

type HostFeatureSelection struct {
	ID          string `json:"id"`
	Key         string `json:"key"`
	Name        string `json:"name"`
	Description string `json:"description"`
	PriceCents  int    `json:"priceCents"`
	Included    bool   `json:"included"`
}

type hostSelection struct {
	Plan            HostPlan
	Features        []HostFeatureSelection
	TotalPriceCents int
}

type HostRequestView struct {
	ID                  string                 `json:"id"`
	Title               string                 `json:"title"`
	Slug                string                 `json:"slug"`
	Status              string                 `json:"status"`
	RequestStatus       string                 `json:"requestStatus"`
	Plan                string                 `json:"plan"`
	PlanName            string                 `json:"planName"`
	OrganizerName       string                 `json:"organizerName"`
	OrganizerEmail      string                 `json:"organizerEmail"`
	EmailVerified       bool                   `json:"emailVerified"`
	TotalPriceCents     int                    `json:"totalPriceCents"`
	SelectedFeatures    []HostFeatureSelection `json:"selectedFeatures"`
	PaymentSubmittedAt  *time.Time             `json:"paymentSubmittedAt"`
	PaymentConfirmedAt  *time.Time             `json:"paymentConfirmedAt"`
	PaymentInstructions string                 `json:"paymentInstructions"`
	HasPaymentQR        bool                   `json:"hasPaymentQr"`
	PaymentQRURL        string                 `json:"paymentQrUrl"`
}

type hostRequestRecord struct {
	ID                 string
	Title              string
	Slug               string
	Status             string
	ApprovalStatus     string
	RequestStatus      string
	Plan               string
	PlanName           string
	OrganizerName      string
	OrganizerEmail     string
	EmailVerified      bool
	TotalPriceCents    int
	SelectedFeatures   []HostFeatureSelection
	PaymentSubmittedAt *time.Time
	PaymentConfirmedAt *time.Time
}

func effectiveRequestStatus(status, approval, requestStatus string) string {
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

func hostPaymentVisible(status string) bool {
	switch status {
	case "approved_awaiting_payment", "payment_submitted", "payment_confirmed", "live":
		return true
	default:
		return false
	}
}

func loadHostPricingData(ctx context.Context) ([]HostPlan, []HostFeature, error) {
	if database.CompPool == nil {
		return nil, nil, errors.New("database unavailable")
	}
	featureRows, err := database.CompPool.Query(ctx, `
		SELECT id::text, key, name, COALESCE(description, ''), price_cents, active, sort_order
		FROM competition.host_features
		WHERE active = TRUE
		ORDER BY sort_order ASC, name ASC
	`)
	if err != nil {
		return nil, nil, err
	}
	defer featureRows.Close()
	features := make([]HostFeature, 0)
	featureByID := map[string]HostFeature{}
	for featureRows.Next() {
		var f HostFeature
		if err := featureRows.Scan(&f.ID, &f.Key, &f.Name, &f.Description, &f.PriceCents, &f.Active, &f.SortOrder); err != nil {
			return nil, nil, err
		}
		features = append(features, f)
		featureByID[f.ID] = f
	}
	if err := featureRows.Err(); err != nil {
		return nil, nil, err
	}

	planRows, err := database.CompPool.Query(ctx, `
		SELECT id::text, key, name, COALESCE(description, ''), price_cents,
		       max_duration_hours, max_waves, max_instances, max_team_size,
		       subdomain_enabled, COALESCE(badge, ''), is_popular, active, sort_order
		FROM competition.host_plans
		WHERE active = TRUE
		ORDER BY sort_order ASC, name ASC
	`)
	if err != nil {
		return nil, nil, err
	}
	defer planRows.Close()
	plans := make([]HostPlan, 0)
	planByID := map[string]int{}
	for planRows.Next() {
		var p HostPlan
		if err := planRows.Scan(&p.ID, &p.Key, &p.Name, &p.Description, &p.PriceCents,
			&p.MaxDurationHours, &p.MaxWaves, &p.MaxInstances, &p.MaxTeamSize,
			&p.SubdomainEnabled, &p.Badge, &p.IsPopular, &p.Active, &p.SortOrder); err != nil {
			return nil, nil, err
		}
		p.IncludedFeatureIDs = []string{}
		p.IncludedFeatures = []HostFeature{}
		planByID[p.ID] = len(plans)
		plans = append(plans, p)
	}
	if err := planRows.Err(); err != nil {
		return nil, nil, err
	}

	linkRows, err := database.CompPool.Query(ctx, `
		SELECT plan_id::text, feature_id::text
		FROM competition.host_plan_features
	`)
	if err != nil {
		return nil, nil, err
	}
	defer linkRows.Close()
	for linkRows.Next() {
		var planID, featureID string
		if err := linkRows.Scan(&planID, &featureID); err != nil {
			return nil, nil, err
		}
		idx, ok := planByID[planID]
		if !ok {
			continue
		}
		feature, ok := featureByID[featureID]
		if !ok {
			continue
		}
		plans[idx].IncludedFeatureIDs = append(plans[idx].IncludedFeatureIDs, featureID)
		plans[idx].IncludedFeatures = append(plans[idx].IncludedFeatures, feature)
	}
	if err := linkRows.Err(); err != nil {
		return nil, nil, err
	}
	return plans, features, nil
}

func resolveHostSelection(ctx context.Context, planID, planKey string, featureIDs []string) (*hostSelection, error) {
	plans, features, err := loadHostPricingData(ctx)
	if err != nil {
		return nil, err
	}
	planID = strings.TrimSpace(planID)
	planKey = strings.ToLower(strings.TrimSpace(planKey))
	var selected *HostPlan
	for i := range plans {
		p := &plans[i]
		if planID != "" {
			if p.ID == planID {
				selected = p
				break
			}
			continue
		}
		if p.Key == planKey {
			selected = p
			break
		}
	}
	if selected == nil {
		return nil, errors.New("The selected hosting plan is not available")
	}

	featureByID := map[string]HostFeature{}
	for _, f := range features {
		featureByID[f.ID] = f
	}
	includedByID := map[string]bool{}
	for _, id := range selected.IncludedFeatureIDs {
		includedByID[id] = true
	}

	orderedIDs := make([]string, 0, len(featureIDs))
	seen := map[string]bool{}
	for _, rawID := range featureIDs {
		id := strings.TrimSpace(rawID)
		if id == "" || seen[id] {
			continue
		}
		if _, ok := featureByID[id]; !ok {
			return nil, errors.New("One or more selected features are not available")
		}
		seen[id] = true
		orderedIDs = append(orderedIDs, id)
	}

	snapshots := make([]HostFeatureSelection, 0, len(selected.IncludedFeatures)+len(orderedIDs))
	for _, f := range selected.IncludedFeatures {
		snapshots = append(snapshots, HostFeatureSelection{
			ID: f.ID, Key: f.Key, Name: f.Name, Description: f.Description,
			PriceCents: f.PriceCents, Included: true,
		})
	}
	total := selected.PriceCents
	selectedAddons := 0
	for _, id := range orderedIDs {
		if includedByID[id] {
			continue
		}
		f := featureByID[id]
		total += f.PriceCents
		selectedAddons++
		snapshots = append(snapshots, HostFeatureSelection{
			ID: f.ID, Key: f.Key, Name: f.Name, Description: f.Description,
			PriceCents: f.PriceCents, Included: false,
		})
	}
	if selected.Key == "custom" && selectedAddons == 0 {
		return nil, errors.New("Select at least one feature for the custom plan")
	}
	return &hostSelection{Plan: *selected, Features: snapshots, TotalPriceCents: total}, nil
}

func hostTokenSecret() []byte {
	if config.AppConfig != nil && len(config.AppConfig.JWTSecret) >= 32 {
		return []byte(config.AppConfig.JWTSecret)
	}
	return []byte(os.Getenv("JWT_SECRET"))
}

func signHostToken(compID string) (string, error) {
	secret := hostTokenSecret()
	if len(secret) < 32 {
		return "", errors.New("host token signing secret unavailable")
	}
	payload := compID + "|" + strconv.FormatInt(time.Now().Add(hostTokenTTL).Unix(), 10)
	mac := hmac.New(sha256.New, secret)
	mac.Write([]byte(payload))
	return base64.RawURLEncoding.EncodeToString([]byte(payload)) + "." + base64.RawURLEncoding.EncodeToString(mac.Sum(nil)), nil
}

func validateHostToken(token string) (string, error) {
	parts := strings.Split(strings.TrimSpace(token), ".")
	if len(parts) != 2 {
		return "", errors.New("invalid host token")
	}
	payloadBytes, err := base64.RawURLEncoding.DecodeString(parts[0])
	if err != nil {
		return "", errors.New("invalid host token")
	}
	sig, err := base64.RawURLEncoding.DecodeString(parts[1])
	if err != nil {
		return "", errors.New("invalid host token")
	}
	secret := hostTokenSecret()
	if len(secret) < 32 {
		return "", errors.New("host token signing secret unavailable")
	}
	mac := hmac.New(sha256.New, secret)
	mac.Write(payloadBytes)
	if !hmac.Equal(sig, mac.Sum(nil)) {
		return "", errors.New("invalid host token")
	}
	payload := string(payloadBytes)
	sep := strings.LastIndex(payload, "|")
	if sep <= 0 || sep >= len(payload)-1 {
		return "", errors.New("invalid host token")
	}
	compID := payload[:sep]
	expUnix, err := strconv.ParseInt(payload[sep+1:], 10, 64)
	if err != nil || time.Now().Unix() > expUnix {
		return "", errors.New("host token expired")
	}
	return compID, nil
}

func requireHostRequest(c *fiber.Ctx) (*hostRequestRecord, string, int, string) {
	token := strings.TrimSpace(c.Get("X-Host-Token"))
	if token == "" {
		return nil, "", fiber.StatusUnauthorized, "Host access token is required"
	}
	tokenCompID, err := validateHostToken(token)
	if err != nil {
		return nil, "", fiber.StatusForbidden, "Invalid or expired host access token"
	}

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	if database.CompPool == nil {
		return nil, "", fiber.StatusServiceUnavailable, "Database not connected"
	}
	row := database.CompPool.QueryRow(ctx, `
		SELECT id::text, title, slug, status, COALESCE(approval_status, 'pending'),
		       COALESCE(request_status, ''), COALESCE(plan, ''), COALESCE(host_plan_name, ''),
		       COALESCE(organizer_name, ''), COALESCE(organizer_email, ''),
		       COALESCE(email_verified, false), COALESCE(total_price_cents, 0),
		       COALESCE(selected_features, '[]'::jsonb), payment_submitted_at, payment_confirmed_at
		FROM competition.competitions
		WHERE id::text = $1
		LIMIT 1
	`, strings.TrimSpace(c.Params("id")))
	var rec hostRequestRecord
	var selectedRaw []byte
	err = row.Scan(&rec.ID, &rec.Title, &rec.Slug, &rec.Status, &rec.ApprovalStatus,
		&rec.RequestStatus, &rec.Plan, &rec.PlanName, &rec.OrganizerName, &rec.OrganizerEmail,
		&rec.EmailVerified, &rec.TotalPriceCents, &selectedRaw, &rec.PaymentSubmittedAt, &rec.PaymentConfirmedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, "", fiber.StatusNotFound, "Host request not found"
	}
	if err != nil {
		return nil, "", fiber.StatusInternalServerError, "Failed to load host request"
	}
	if subtle.ConstantTimeCompare([]byte(tokenCompID), []byte(rec.ID)) != 1 {
		return nil, "", fiber.StatusForbidden, "Invalid host access token"
	}
	if len(selectedRaw) > 0 {
		_ = json.Unmarshal(selectedRaw, &rec.SelectedFeatures)
	}
	if rec.SelectedFeatures == nil {
		rec.SelectedFeatures = []HostFeatureSelection{}
	}
	return &rec, token, 0, ""
}

func hostRequestView(ctx context.Context, rec *hostRequestRecord, token string) HostRequestView {
	status := effectiveRequestStatus(rec.Status, rec.ApprovalStatus, rec.RequestStatus)
	view := HostRequestView{
		ID:                 rec.ID,
		Title:              rec.Title,
		Slug:               rec.Slug,
		Status:             rec.Status,
		RequestStatus:      status,
		Plan:               rec.Plan,
		PlanName:           rec.PlanName,
		OrganizerName:      rec.OrganizerName,
		OrganizerEmail:     rec.OrganizerEmail,
		EmailVerified:      rec.EmailVerified,
		TotalPriceCents:    rec.TotalPriceCents,
		SelectedFeatures:   rec.SelectedFeatures,
		PaymentSubmittedAt: rec.PaymentSubmittedAt,
		PaymentConfirmedAt: rec.PaymentConfirmedAt,
	}
	if !hostPaymentVisible(status) {
		return view
	}
	view.PaymentQRURL = "/api/competitions/host/requests/" + rec.ID + "/payment-qr"
	if database.CompPool != nil {
		var instructions string
		var qrFilename *string
		err := database.CompPool.QueryRow(ctx, `
			SELECT instructions, qr_filename FROM competition.host_payment_settings WHERE id = TRUE
		`).Scan(&instructions, &qrFilename)
		if err == nil {
			view.PaymentInstructions = instructions
			view.HasPaymentQR = qrFilename != nil && strings.TrimSpace(*qrFilename) != ""
		}
	}
	return view
}

// GetHostPricing returns active host plans and features configured by an administrator.
// GET /api/competitions/host/pricing
func GetHostPricing(c *fiber.Ctx) error {
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	plans, features, err := loadHostPricingData(ctx)
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Failed to load host pricing"})
	}
	return c.JSON(fiber.Map{"plans": plans, "features": features})
}

// GetHostRequestStatus returns the lifecycle and payment details for a host request.
// GET /api/competitions/host/requests/:id (X-Host-Token)
func GetHostRequestStatus(c *fiber.Ctx) error {
	rec, token, status, message := requireHostRequest(c)
	if status != 0 {
		return c.Status(status).JSON(fiber.Map{"message": message})
	}
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	return c.JSON(fiber.Map{"request": hostRequestView(ctx, rec, token), "token": token})
}

// SubmitHostPayment marks an approved-awaiting-payment request as payment submitted.
// POST /api/competitions/host/requests/:id/payment-submitted (X-Host-Token)
func SubmitHostPayment(c *fiber.Ctx) error {
	rec, _, status, message := requireHostRequest(c)
	if status != 0 {
		return c.Status(status).JSON(fiber.Map{"message": message})
	}
	current := effectiveRequestStatus(rec.Status, rec.ApprovalStatus, rec.RequestStatus)
	if current != "approved_awaiting_payment" {
		return c.Status(fiber.StatusConflict).JSON(fiber.Map{
			"message": "Payment can only be submitted after approval and before payment confirmation",
		})
	}
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	tag, err := database.CompPool.Exec(ctx, `
		UPDATE competition.competitions
		SET request_status = 'payment_submitted', payment_submitted_at = NOW(), updated_at = NOW()
		WHERE id = $1::uuid AND request_status = 'approved_awaiting_payment'
	`, rec.ID)
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Failed to submit payment"})
	}
	if tag.RowsAffected() == 0 {
		return c.Status(fiber.StatusConflict).JSON(fiber.Map{"message": "Payment has already been submitted or the request is not awaiting payment"})
	}
	return c.JSON(fiber.Map{"success": true, "requestStatus": "payment_submitted"})
}

func validatePaymentQRImage(data []byte) (string, error) {
	if len(data) == 0 {
		return "", errors.New("QR image is empty")
	}
	trimmed := strings.ToLower(strings.TrimSpace(string(data)))
	if strings.HasPrefix(trimmed, "<svg") || strings.HasPrefix(trimmed, "<html") ||
		strings.HasPrefix(trimmed, "<!doctype html") || strings.Contains(trimmed, "xmlns=\"http://www.w3.org/2000/svg\"") {
		return "", errors.New("SVG and HTML images are not allowed")
	}
	if len(data) >= 8 && bytes.Equal(data[:8], []byte{0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A}) {
		return "image/png", nil
	}
	if len(data) >= 3 && data[0] == 0xFF && data[1] == 0xD8 && data[2] == 0xFF {
		return "image/jpeg", nil
	}
	if len(data) >= 12 && string(data[:4]) == "RIFF" && string(data[8:12]) == "WEBP" {
		return "image/webp", nil
	}
	return "", errors.New("only PNG, JPEG or WebP QR images are allowed")
}

// GetHostPaymentQR serves the configured payment QR only to an approved host request.
// GET /api/competitions/host/requests/:id/payment-qr (X-Host-Token)
func GetHostPaymentQR(c *fiber.Ctx) error {
	rec, _, status, message := requireHostRequest(c)
	if status != 0 {
		return c.Status(status).JSON(fiber.Map{"message": message})
	}
	current := effectiveRequestStatus(rec.Status, rec.ApprovalStatus, rec.RequestStatus)
	if !hostPaymentVisible(current) {
		return c.Status(fiber.StatusForbidden).JSON(fiber.Map{"message": "Payment QR is available only after admin approval"})
	}
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	var qrFilename *string
	err := database.CompPool.QueryRow(ctx, `
		SELECT qr_filename FROM competition.host_payment_settings WHERE id = TRUE
	`).Scan(&qrFilename)
	if err != nil || qrFilename == nil || strings.TrimSpace(*qrFilename) == "" {
		return c.Status(fiber.StatusNotFound).JSON(fiber.Map{"message": "Payment QR is not configured"})
	}
	var contentType string
	var data []byte
	err = database.CompPool.QueryRow(ctx, `
		SELECT content_type, data FROM competition.media_uploads
		WHERE filename = $1 AND kind = 'host_payment_qr'
		LIMIT 1
	`, *qrFilename).Scan(&contentType, &data)
	if errors.Is(err, pgx.ErrNoRows) {
		return c.Status(fiber.StatusNotFound).JSON(fiber.Map{"message": "Payment QR is not configured"})
	}
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Failed to load payment QR"})
	}
	safeMime, err := validatePaymentQRImage(data)
	if err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "Stored payment QR is not a supported image"})
	}
	ext := "png"
	if safeMime == "image/jpeg" {
		ext = "jpg"
	} else if safeMime == "image/webp" {
		ext = "webp"
	}
	c.Set("X-Content-Type-Options", "nosniff")
	c.Set("Content-Type", safeMime)
	c.Set("Content-Disposition", fmt.Sprintf("inline; filename=\"payment-qr.%s\"", ext))
	c.Set("Cache-Control", "private, no-store")
	return c.Send(data)
}
