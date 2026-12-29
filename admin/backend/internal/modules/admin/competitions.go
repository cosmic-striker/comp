// Package admin is the platform-administrator API of the competition configuration service
// (mounted at /api/admin behind middleware.AdminRequired). The Admin panel backend forwards the
// administrator's own token here, so every competition-database write happens in this service
// and the role is re-checked here.
package admin

import (
	"context"
	"crypto/rand"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"math/big"
	"regexp"
	"strings"
	"time"

	"github.com/ExoQuest/exoquest-competition-config-backend-go/internal/database"
	"github.com/ExoQuest/exoquest-competition-config-backend-go/internal/mailer"
	"github.com/ExoQuest/exoquest-competition-config-backend-go/internal/models"
	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"golang.org/x/crypto/bcrypt"
)

var (
	slugRe        = regexp.MustCompile(`^[a-z0-9](?:[a-z0-9-]{0,118}[a-z0-9])?$`)
	usernameRe    = regexp.MustCompile(`^[A-Za-z0-9_.-]{3,64}$`)
	nonSlug       = regexp.MustCompile(`[^a-z0-9]+`)
	adminStatuses = map[string]bool{"draft": true, "published": true, "registration_open": true, "active": true, "live": true, "ended": true, "archived": true}
	plans         = map[string]bool{"basic": true, "pro": true, "enterprise": true}
)

func serverError(c *fiber.Ctx, op string, err error) error {
	log.Printf("[Config Admin] %s failed: %v", op, err)
	return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Failed to " + op})
}

func badRequest(c *fiber.Ctx, msg string) error {
	return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": msg})
}

func slugify(s string) string {
	s = strings.Trim(nonSlug.ReplaceAllString(strings.ToLower(s), "-"), "-")
	if len(s) > 120 {
		s = strings.Trim(s[:120], "-")
	}
	return s
}

// randomPassword returns a 16-character password from a 62-symbol alphabet (crypto/rand, ~95 bits).
func randomPassword() (string, error) {
	const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789"
	out := make([]byte, 16)
	for i := range out {
		n, err := rand.Int(rand.Reader, big.NewInt(int64(len(alphabet))))
		if err != nil {
			return "", err
		}
		out[i] = alphabet[n.Int64()]
	}
	return "Exo-" + string(out), nil
}

// competitionInput holds the fields the admin competition form sends (subset stored in columns).
type competitionInput struct {
	Title                 *string    `json:"title"`
	Slug                  *string    `json:"slug"`
	Description           *string    `json:"description"`
	Plan                  *string    `json:"plan"`
	ParticipationType     *string    `json:"participationType"`
	TeamSize              *int       `json:"teamSize"`
	MaxTeamSize           *int       `json:"maxTeamSize"`
	Status                *string    `json:"status"`
	StartTime             *time.Time `json:"startTime"`
	EndTime               *time.Time `json:"endTime"`
	Rules                 *string    `json:"rules"`
	DynamicScoring        *bool      `json:"dynamicScoring"`
	Visibility            *string    `json:"visibility"`
	MaxWaves              *int       `json:"maxWaves"`
	MaxInstances          *int       `json:"maxInstances"`
	CheatDetectionEnabled *bool      `json:"cheatDetectionEnabled"`
	CustomThemeAccess     *bool      `json:"customThemeAccess"`
	WebhookEnabled        *bool      `json:"webhookEnabled"`
	DataExportEnabled     *bool      `json:"dataExportEnabled"`
	MailServiceEnabled    *bool      `json:"mailServiceEnabled"`
	IPRestrictionEnabled  *bool      `json:"ipRestrictionEnabled"`
}

type adminCompetitionSnapshot struct {
	ID                   string
	StartsAt             time.Time
	EndsAt               time.Time
	Title                string
	Slug                 string
	Description          string
	Plan                 string
	ParticipationMode    string
	TeamMaxSize          int
	Status               string
	Rules                string
	IsPublic             bool
	DynamicScoring       bool
	MaxWaves             int
	MaxInstances         int
	CheatDetection       bool
	CustomThemeAccess    bool
	WebhookEnabled       bool
	DataExportEnabled    bool
	MailServiceEnabled   bool
	IPRestrictionEnabled bool
}

func adminActorID(c *fiber.Ctx) (string, bool) {
	id, _ := c.Locals("userId").(string)
	if _, err := uuid.Parse(id); err != nil {
		return "", false
	}
	return id, true
}

func jsonValuesEqual(a, b any) bool {
	aj, _ := json.Marshal(a)
	bj, _ := json.Marshal(b)
	return string(aj) == string(bj)
}

// validate normalizes values and rejects out-of-range input (server-side, Security §5).
func (in *competitionInput) validate(creating bool) string {
	if in.Title != nil {
		t := strings.TrimSpace(*in.Title)
		in.Title = &t
		if t == "" || len(t) > 200 {
			return "title is required (max 200 characters)"
		}
	} else if creating {
		return "title is required"
	}
	if in.Slug != nil {
		s := strings.ToLower(strings.TrimSpace(*in.Slug))
		in.Slug = &s
		if s != "" && !slugRe.MatchString(s) {
			return "slug may contain lowercase letters, digits and dashes (max 120)"
		}
	}
	if in.Plan != nil {
		p := strings.ToLower(strings.TrimSpace(*in.Plan))
		in.Plan = &p
		if !plans[p] {
			return "plan must be basic, pro or enterprise"
		}
	}
	if in.ParticipationType != nil {
		p := strings.ToLower(strings.TrimSpace(*in.ParticipationType))
		if p != "team" && p != "individual" {
			return "participationType must be team or individual"
		}
		in.ParticipationType = &p
	}
	if in.Status != nil {
		st := strings.ToLower(strings.TrimSpace(*in.Status))
		if !adminStatuses[st] {
			return "status is not a valid competition status"
		}
		in.Status = &st
	}
	for _, v := range []*int{in.TeamSize, in.MaxTeamSize} {
		if v != nil && (*v < 1 || *v > 100) {
			return "team size must be between 1 and 100"
		}
	}
	for _, v := range []*int{in.MaxWaves, in.MaxInstances} {
		if v != nil && (*v < 0 || *v > 10000) {
			return "maxWaves/maxInstances out of range"
		}
	}
	if in.Description != nil && len(*in.Description) > 20000 {
		return "description is too long"
	}
	if in.Rules != nil && len(*in.Rules) > 20000 {
		return "rules are too long"
	}
	if creating && (in.StartTime == nil || in.EndTime == nil) {
		return "startTime and endTime are required"
	}
	if in.StartTime != nil && in.EndTime != nil && !in.EndTime.After(*in.StartTime) {
		return "endTime must be after startTime"
	}
	return ""
}

func teamMax(in *competitionInput) *int {
	if in.MaxTeamSize != nil {
		return in.MaxTeamSize
	}
	return in.TeamSize
}

func isPublic(in *competitionInput) *bool {
	if in.Visibility == nil {
		return nil
	}
	v := !strings.EqualFold(strings.TrimSpace(*in.Visibility), "private")
	return &v
}

func uniqueViolation(err error) bool {
	var pgErr *pgconn.PgError
	return errors.As(err, &pgErr) && pgErr.Code == "23505"
}

// CreateCompetition creates an approved competition directly (admin-created, no host request).
// POST /api/admin/competitions
// @Summary      Create Competition
// @Tags         admin competitions
// @Security     BearerAuth
// @Accept       json
// @Produce      json
// @Param        request body map[string]interface{} true "Request payload"
// @Success      200 {object} map[string]interface{} "Success response"
// @Router       /admin/competitions [post]
func CreateCompetition(c *fiber.Ctx) error {
	var in competitionInput
	if err := c.BodyParser(&in); err != nil {
		return badRequest(c, "Invalid request body")
	}
	if msg := in.validate(true); msg != "" {
		return badRequest(c, msg)
	}
	slug := ""
	if in.Slug != nil {
		slug = *in.Slug
	}
	if slug == "" {
		slug = slugify(*in.Title)
	}
	if slug == "" {
		return badRequest(c, "could not derive a slug from the title")
	}
	str := func(p *string, def string) string {
		if p == nil {
			return def
		}
		return *p
	}
	status := str(in.Status, "published")
	plan := str(in.Plan, "pro")
	mode := str(in.ParticipationType, "team")
	maxSize := 4
	if m := teamMax(&in); m != nil {
		maxSize = *m
	}
	public := true
	if p := isPublic(&in); p != nil {
		public = *p
	}
	creator, _ := c.Locals("userId").(string)

	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	var id string
	err := database.CompPool.QueryRow(ctx, `
		INSERT INTO competition.competitions (
			ownership_type, title, slug, description, primary_domain, status, approval_status, plan,
			participation_mode, team_min_size, team_max_size, starts_at, ends_at, is_public, requires_approval,
			rules, created_by, email_verified
		) VALUES ('exoquest', $1, $2, $3, $4, $5, 'approved', $6, $7, 1, $8, $9, $10, $11, FALSE, $12,
		          CASE WHEN $13 ~ '^[0-9a-fA-F-]{36}$' THEN $13::uuid END, TRUE)
		RETURNING id::text;
	`, *in.Title, slug, str(in.Description, ""), slug+".exoquest.dev", status, plan, mode, maxSize,
		*in.StartTime, *in.EndTime, public, str(in.Rules, ""), creator).Scan(&id)
	if uniqueViolation(err) {
		return c.Status(fiber.StatusConflict).JSON(fiber.Map{"message": "A competition with this slug already exists"})
	}
	if err != nil {
		return serverError(c, "create competition", err)
	}
	if err := applyOptional(ctx, database.CompPool, id, &in); err != nil {
		return serverError(c, "create competition", err)
	}
	return c.Status(fiber.StatusCreated).JSON(fiber.Map{"message": "Competition created", "id": id, "slug": slug, "status": status})
}

type execer interface {
	Exec(ctx context.Context, sql string, args ...any) (pgconn.CommandTag, error)
}

// applyOptional updates the feature/limit columns present in the input.
func applyOptional(ctx context.Context, db execer, id string, in *competitionInput) error {
	set := []string{}
	args := []any{id}
	add := func(col string, v any) {
		args = append(args, v)
		set = append(set, fmt.Sprintf("%s = $%d", col, len(args)))
	}
	if in.DynamicScoring != nil {
		add("dynamic_scoring", *in.DynamicScoring)
	}
	if in.MaxWaves != nil {
		add("max_waves", *in.MaxWaves)
	}
	if in.MaxInstances != nil {
		add("max_instances", *in.MaxInstances)
	}
	if in.CheatDetectionEnabled != nil {
		add("cheat_detection_enabled", *in.CheatDetectionEnabled)
	}
	if in.CustomThemeAccess != nil {
		add("custom_theme_access", *in.CustomThemeAccess)
	}
	if in.WebhookEnabled != nil {
		add("webhook_enabled", *in.WebhookEnabled)
	}
	if in.DataExportEnabled != nil {
		add("data_export_enabled", *in.DataExportEnabled)
	}
	if in.MailServiceEnabled != nil {
		add("mail_service_enabled", *in.MailServiceEnabled)
	}
	if in.IPRestrictionEnabled != nil {
		add("ip_restriction_enabled", *in.IPRestrictionEnabled)
	}
	if len(set) == 0 {
		return nil
	}
	_, err := db.Exec(ctx, `UPDATE competition.competitions SET `+strings.Join(set, ", ")+`, updated_at = NOW() WHERE id = $1::uuid`, args...)
	return err
}

// UpdateCompetition updates editable competition fields (whitelisted columns only).
// PUT|PATCH /api/admin/competitions/:id
// @Summary      Update Competition
// @Tags         admin competitions
// @Security     BearerAuth
// @Accept       json
// @Produce      json
// @Param        id path string true "Competition ID"
// @Param        request body map[string]interface{} true "Request payload"
// @Success      200 {object} map[string]interface{} "Success response"
// @Router       /admin/competitions/{id} [put]
func UpdateCompetition(c *fiber.Ctx) error {
	var in competitionInput
	if err := c.BodyParser(&in); err != nil {
		return badRequest(c, "Invalid request body")
	}
	if msg := in.validate(false); msg != "" {
		return badRequest(c, msg)
	}
	actorID, ok := adminActorID(c)
	if !ok {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"message": "Authentication required"})
	}
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	tx, err := database.CompPool.Begin(ctx)
	if err != nil {
		return serverError(c, "update competition", err)
	}
	defer tx.Rollback(ctx)

	var snap adminCompetitionSnapshot
	err = tx.QueryRow(ctx, `
		SELECT id::text, starts_at, ends_at, title, slug, COALESCE(description, ''),
		       COALESCE(plan, 'pro'), COALESCE(participation_mode, 'team'), COALESCE(team_max_size, 4),
		       status, COALESCE(rules, ''), COALESCE(is_public, true),
		       COALESCE(dynamic_scoring, true), COALESCE(max_waves, 0), COALESCE(max_instances, 0),
		       COALESCE(cheat_detection_enabled, false), COALESCE(custom_theme_access, false),
		       COALESCE(webhook_enabled, false), COALESCE(data_export_enabled, false),
		       COALESCE(mail_service_enabled, false), COALESCE(ip_restriction_enabled, false)
		FROM competition.competitions
		WHERE (id::text = $1 OR slug = $1) AND status <> 'trashed'
		FOR UPDATE
	`, c.Params("id")).Scan(&snap.ID, &snap.StartsAt, &snap.EndsAt, &snap.Title, &snap.Slug,
		&snap.Description, &snap.Plan, &snap.ParticipationMode, &snap.TeamMaxSize, &snap.Status,
		&snap.Rules, &snap.IsPublic, &snap.DynamicScoring, &snap.MaxWaves, &snap.MaxInstances,
		&snap.CheatDetection, &snap.CustomThemeAccess, &snap.WebhookEnabled, &snap.DataExportEnabled,
		&snap.MailServiceEnabled, &snap.IPRestrictionEnabled)
	if errors.Is(err, pgx.ErrNoRows) {
		return c.Status(fiber.StatusNotFound).JSON(fiber.Map{"message": "Competition not found"})
	}
	if err != nil {
		return serverError(c, "update competition", err)
	}
	id := snap.ID
	startsAt := snap.StartsAt
	endsAt := snap.EndsAt
	if in.StartTime != nil {
		startsAt = *in.StartTime
	}
	if in.EndTime != nil {
		endsAt = *in.EndTime
	}
	if !endsAt.After(startsAt) {
		return badRequest(c, "endTime must be after startTime")
	}
	changes := map[string]map[string]any{}
	addChange := func(field string, oldVal, newVal any) {
		if !jsonValuesEqual(oldVal, newVal) {
			changes[field] = map[string]any{"old": oldVal, "new": newVal}
		}
	}
	if in.Title != nil {
		addChange("title", snap.Title, *in.Title)
	}
	if in.Slug != nil && *in.Slug != "" {
		addChange("slug", snap.Slug, *in.Slug)
	}
	if in.Description != nil {
		addChange("description", snap.Description, *in.Description)
	}
	if in.Plan != nil {
		addChange("plan", snap.Plan, *in.Plan)
	}
	if in.ParticipationType != nil {
		addChange("participationType", snap.ParticipationMode, *in.ParticipationType)
	}
	if m := teamMax(&in); m != nil {
		field := "teamSize"
		if in.MaxTeamSize != nil {
			field = "maxTeamSize"
		}
		addChange(field, snap.TeamMaxSize, *m)
	}
	if in.Status != nil {
		addChange("status", snap.Status, *in.Status)
	}
	if in.Rules != nil {
		addChange("rules", snap.Rules, *in.Rules)
	}
	if p := isPublic(&in); p != nil {
		oldVisibility := "private"
		if snap.IsPublic {
			oldVisibility = "public"
		}
		newVisibility := "private"
		if *p {
			newVisibility = "public"
		}
		addChange("visibility", oldVisibility, newVisibility)
	}
	if in.StartTime != nil && !startsAt.Equal(snap.StartsAt) {
		addChange("startTime", snap.StartsAt.UTC().Format(time.RFC3339Nano), startsAt.UTC().Format(time.RFC3339Nano))
	}
	if in.EndTime != nil && !endsAt.Equal(snap.EndsAt) {
		addChange("endTime", snap.EndsAt.UTC().Format(time.RFC3339Nano), endsAt.UTC().Format(time.RFC3339Nano))
	}
	if in.DynamicScoring != nil {
		addChange("dynamicScoring", snap.DynamicScoring, *in.DynamicScoring)
	}
	if in.MaxWaves != nil {
		addChange("maxWaves", snap.MaxWaves, *in.MaxWaves)
	}
	if in.MaxInstances != nil {
		addChange("maxInstances", snap.MaxInstances, *in.MaxInstances)
	}
	if in.CheatDetectionEnabled != nil {
		addChange("cheatDetectionEnabled", snap.CheatDetection, *in.CheatDetectionEnabled)
	}
	if in.CustomThemeAccess != nil {
		addChange("customThemeAccess", snap.CustomThemeAccess, *in.CustomThemeAccess)
	}
	if in.WebhookEnabled != nil {
		addChange("webhookEnabled", snap.WebhookEnabled, *in.WebhookEnabled)
	}
	if in.DataExportEnabled != nil {
		addChange("dataExportEnabled", snap.DataExportEnabled, *in.DataExportEnabled)
	}
	if in.MailServiceEnabled != nil {
		addChange("mailServiceEnabled", snap.MailServiceEnabled, *in.MailServiceEnabled)
	}
	if in.IPRestrictionEnabled != nil {
		addChange("ipRestrictionEnabled", snap.IPRestrictionEnabled, *in.IPRestrictionEnabled)
	}

	set := []string{"starts_at = $2", "ends_at = $3"}
	args := []any{id, startsAt, endsAt}
	add := func(col string, v any) {
		args = append(args, v)
		set = append(set, fmt.Sprintf("%s = $%d", col, len(args)))
	}
	if in.Title != nil {
		add("title", *in.Title)
	}
	if in.Slug != nil && *in.Slug != "" {
		add("slug", *in.Slug)
	}
	if in.Description != nil {
		add("description", *in.Description)
	}
	if in.Plan != nil {
		add("plan", *in.Plan)
	}
	if in.ParticipationType != nil {
		add("participation_mode", *in.ParticipationType)
	}
	if m := teamMax(&in); m != nil {
		add("team_max_size", *m)
	}
	if in.Status != nil {
		add("status", *in.Status)
	}
	if in.Rules != nil {
		add("rules", *in.Rules)
	}
	if p := isPublic(&in); p != nil {
		add("is_public", *p)
	}
	if _, err := tx.Exec(ctx, `UPDATE competition.competitions SET `+strings.Join(set, ", ")+`, updated_at = NOW() WHERE id = $1::uuid`, args...); err != nil {
		if uniqueViolation(err) {
			return c.Status(fiber.StatusConflict).JSON(fiber.Map{"message": "A competition with this slug already exists"})
		}
		return serverError(c, "update competition", err)
	}
	if err := applyOptional(ctx, tx, id, &in); err != nil {
		return serverError(c, "update competition", err)
	}
	changesJSON, err := json.Marshal(changes)
	if err != nil {
		return serverError(c, "record competition audit log", err)
	}
	if _, err := tx.Exec(ctx, `
		INSERT INTO competition.organizer_audit_log
			(organizer_id, actor_admin_id, competition_id, action, target_type, target_id, ip, user_agent, changed_fields)
		VALUES (NULL, $1::uuid, $2::uuid, 'admin_edit', 'competition', $2::uuid::text, $3, $4, $5::jsonb)
	`, actorID, id, c.IP(), c.Get("User-Agent"), string(changesJSON)); err != nil {
		return serverError(c, "record competition audit log", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return serverError(c, "update competition", err)
	}
	return c.JSON(fiber.Map{"message": "Competition updated", "id": id})
}

// DeleteCompetition soft-deletes a competition (status 'trashed'); teams, solves and audit data are kept.
// DELETE /api/admin/competitions/:id
// @Summary      Delete Competition
// @Tags         admin competitions
// @Security     BearerAuth
// @Produce      json
// @Param        id path string true "Competition ID"
// @Success      200 {object} map[string]interface{} "Success response"
// @Router       /admin/competitions/{id} [delete]
func DeleteCompetition(c *fiber.Ctx) error {
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	tag, err := database.CompPool.Exec(ctx,
		`UPDATE competition.competitions SET status = 'trashed', updated_at = NOW() WHERE (id::text = $1 OR slug = $1) AND status <> 'trashed'`,
		c.Params("id"))
	if err != nil {
		return serverError(c, "delete competition", err)
	}
	if tag.RowsAffected() == 0 {
		return c.Status(fiber.StatusNotFound).JSON(fiber.Map{"message": "Competition not found"})
	}
	return c.JSON(fiber.Map{"message": "Competition moved to trash"})
}

type adminCompetitionRow struct {
	ID                string    `json:"id"`
	Title             string    `json:"title"`
	Slug              string    `json:"slug"`
	Description       string    `json:"description"`
	Status            string    `json:"status"`
	ApprovalStatus    string    `json:"approvalStatus"`
	RejectionReason   string    `json:"rejectionReason"`
	OrganizerName     string    `json:"organizerName"`
	OrganizerEmail    string    `json:"organizerEmail"`
	Organization      string    `json:"organization"`
	Plan              string    `json:"plan"`
	ParticipationMode string    `json:"participationType"`
	EmailVerified     bool      `json:"emailVerified"`
	StartTime         time.Time `json:"startTime"`
	EndTime           time.Time `json:"endTime"`
	CreatedAt         time.Time `json:"createdAt"`
	UpdatedAt         time.Time `json:"updatedAt"`
}

// ListCompetitions returns all non-trashed competitions for the platform-admin
// review queue, optionally filtered by approval status.
// GET /api/admin/competitions?approvalStatus=pending
func ListCompetitions(c *fiber.Ctx) error {
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	statusFilter := strings.ToLower(strings.TrimSpace(c.Query("approvalStatus")))
	rows, err := database.CompPool.Query(ctx, `
		SELECT id::text, title, slug, COALESCE(description, ''), status,
		       COALESCE(approval_status, 'approved'), COALESCE(rejection_reason, ''),
		       COALESCE(organizer_name, ''), COALESCE(organizer_email::text, ''),
		       COALESCE(organization, ''), COALESCE(plan, 'pro'), participation_mode,
		       COALESCE(email_verified, false), starts_at, ends_at, created_at, updated_at
		FROM competition.competitions
		WHERE status <> 'trashed'
		  AND ($1 = '' OR lower(COALESCE(approval_status, 'approved')) = $1)
		ORDER BY created_at DESC
		LIMIT 500
	`, statusFilter)
	if err != nil {
		return serverError(c, "list competitions", err)
	}
	defer rows.Close()
	out := make([]adminCompetitionRow, 0)
	for rows.Next() {
		var row adminCompetitionRow
		if err := rows.Scan(&row.ID, &row.Title, &row.Slug, &row.Description, &row.Status,
			&row.ApprovalStatus, &row.RejectionReason, &row.OrganizerName, &row.OrganizerEmail,
			&row.Organization, &row.Plan, &row.ParticipationMode, &row.EmailVerified,
			&row.StartTime, &row.EndTime, &row.CreatedAt, &row.UpdatedAt); err != nil {
			return serverError(c, "list competitions", err)
		}
		out = append(out, row)
	}
	if err := rows.Err(); err != nil {
		return serverError(c, "list competitions", err)
	}
	return c.JSON(fiber.Map{"competitions": out})
}

// RequestCompetitionChanges marks a host request as needing changes and stores
// the reviewer's note for the organizer.
// POST /api/admin/competitions/:id/request-changes  {message}
func RequestCompetitionChanges(c *fiber.Ctx) error {
	var body struct {
		Message string `json:"message"`
		Reason  string `json:"reason"`
	}
	if err := c.BodyParser(&body); err != nil {
		return badRequest(c, "Invalid request body")
	}
	message := strings.TrimSpace(body.Message)
	if message == "" {
		message = strings.TrimSpace(body.Reason)
	}
	if message == "" {
		return badRequest(c, "A message describing the requested changes is required")
	}
	if len(message) > 2000 {
		return badRequest(c, "message must be at most 2000 characters")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	tag, err := database.CompPool.Exec(ctx, `
		UPDATE competition.competitions
		SET approval_status = 'changes_requested', status = 'pending_approval',
		    rejection_reason = $2, updated_at = NOW()
		WHERE (id::text = $1 OR slug = $1) AND status <> 'trashed'
	`, c.Params("id"), message)
	if err != nil {
		return serverError(c, "request competition changes", err)
	}
	if tag.RowsAffected() == 0 {
		return c.Status(fiber.StatusNotFound).JSON(fiber.Map{"message": "Competition request not found"})
	}
	if row := database.CompPool.QueryRow(ctx, `
		SELECT id::text, title, slug, COALESCE(plan, 'pro'), COALESCE(organizer_name, ''),
		       COALESCE(organizer_email::text, '')
		FROM competition.competitions WHERE (id::text = $1 OR slug = $1) LIMIT 1
	`, c.Params("id")); row != nil {
		var comp models.Competition
		if err := row.Scan(&comp.ID, &comp.Title, &comp.Slug, &comp.Plan, &comp.OrganizerName, &comp.OrganizerEmail); err == nil {
			mailer.SendCompetitionChangesRequested(&comp, message)
		}
	}
	return c.JSON(fiber.Map{
		"message": "Changes requested from the organizer",
		"competition": fiber.Map{
			"id": c.Params("id"), "approvalStatus": "changes_requested", "status": "pending_approval",
			"rejectionReason": message,
		},
	})
}

// ApproveCompetition approves a host request: competition becomes active, organizer credentials are
// (re)issued, and the organizer is emailed only after everything is committed.
// POST /api/admin/competitions/:id/approve  {username?, password?}
// @Summary      Approve Competition
// @Tags         admin competitions
// @Security     BearerAuth
// @Produce      json
// @Param        id path string true "Competition ID"
// @Success      200 {object} map[string]interface{} "Success response"
// @Router       /admin/competitions/{id}/approve [post]
func ApproveCompetition(c *fiber.Ctx) error {
	var req struct {
		Username string `json:"username"`
		Password string `json:"password"`
	}
	_ = c.BodyParser(&req)

	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()
	tx, err := database.CompPool.Begin(ctx)
	if err != nil {
		return serverError(c, "approve competition", err)
	}
	defer tx.Rollback(ctx)

	var comp models.Competition
	err = tx.QueryRow(ctx, `
		SELECT id::text, title, slug, COALESCE(plan, 'pro'), status, COALESCE(approval_status, 'pending'),
		       COALESCE(organizer_name, ''), COALESCE(organizer_email, ''), COALESCE(warden_email, ''), starts_at, ends_at
		FROM competition.competitions WHERE (id::text = $1 OR slug = $1) AND status <> 'trashed' FOR UPDATE;
	`, c.Params("id")).Scan(&comp.ID, &comp.Title, &comp.Slug, &comp.Plan, &comp.Status, &comp.ApprovalStatus,
		&comp.OrganizerName, &comp.OrganizerEmail, &comp.WardenEmail, &comp.StartTime, &comp.EndTime)
	if errors.Is(err, pgx.ErrNoRows) {
		return c.Status(fiber.StatusNotFound).JSON(fiber.Map{"message": "Competition request not found"})
	}
	if err != nil {
		return serverError(c, "approve competition", err)
	}
	if comp.Status == "pending_email_verification" {
		return c.Status(fiber.StatusConflict).JSON(fiber.Map{"message": "The organizer has not verified their email yet"})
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
			return serverError(c, "approve competition", err)
		}
	} else if len(password) < 12 || len(password) > 72 {
		return badRequest(c, "password must be 12-72 characters")
	}
	hashed, err := bcrypt.GenerateFromPassword([]byte(password), bcrypt.DefaultCost)
	if err != nil {
		return serverError(c, "approve competition", err)
	}

	status := "active"
	if time.Now().After(comp.EndTime) {
		status = "ended"
	}
	oneTimeToken := uuid.NewString()
	if _, err := tx.Exec(ctx, `
		UPDATE competition.competitions
		SET status = $2, approval_status = 'approved', rejection_reason = '', warden_email = $3, updated_at = NOW()
		WHERE id = $1::uuid;
	`, comp.ID, status, organizerEmail); err != nil {
		return serverError(c, "approve competition", err)
	}
	// Upsert without relying on the UNIQUE constraint (it may be absent where duplicates exist).
	tag, err := tx.Exec(ctx, `
		UPDATE competition.organizer_credentials
		SET email = $3, password_hash = $4, one_time_login_token = $5, token_expires_at = NOW() + INTERVAL '7 days',
		    status = 'active', must_change_password = TRUE, updated_at = NOW()
		WHERE competition_id = $1::uuid AND username = $2;
	`, comp.ID, username, organizerEmail, string(hashed), oneTimeToken)
	if err == nil && tag.RowsAffected() == 0 {
		_, err = tx.Exec(ctx, `
			INSERT INTO competition.organizer_credentials (competition_id, username, email, password_hash, role,
			                                               one_time_login_token, token_expires_at, status, must_change_password)
			VALUES ($1::uuid, $2, $3, $4, 'organizer', $5, NOW() + INTERVAL '7 days', 'active', TRUE);
		`, comp.ID, username, organizerEmail, string(hashed), oneTimeToken)
	}
	if err != nil {
		return serverError(c, "approve competition", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return serverError(c, "approve competition", err)
	}

	comp.Status, comp.ApprovalStatus, comp.WardenEmail = status, "approved", organizerEmail
	mailer.SendCompetitionApprovedOrganizerNotification(&comp, organizerEmail, username, password, oneTimeToken)
	return c.JSON(fiber.Map{
		"message":     "Competition approved successfully and Organizer credentials dispatched",
		"competition": fiber.Map{"id": comp.ID, "slug": comp.Slug, "title": comp.Title, "status": status, "approvalStatus": "approved"},
		"username":    username,
	})
}

// RejectCompetition rejects a host request.
// POST /api/admin/competitions/:id/reject  {reason}
// @Summary      Reject Competition
// @Tags         admin competitions
// @Security     BearerAuth
// @Produce      json
// @Param        id path string true "Competition ID"
// @Success      200 {object} map[string]interface{} "Success response"
// @Router       /admin/competitions/{id}/reject [post]
var sendRejectionEmail = mailer.SendCompetitionRejected

func RejectCompetition(c *fiber.Ctx) error {
	var body struct {
		Reason string `json:"reason"`
	}
	_ = c.BodyParser(&body)
	reason := strings.TrimSpace(body.Reason)
	if reason == "" {
		reason = "Specification did not meet platform verification guidelines."
	}
	if len(reason) > 2000 {
		return badRequest(c, "reason must be at most 2000 characters")
	}
	actorID, ok := adminActorID(c)
	if !ok {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"message": "Authentication required"})
	}
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	tx, err := database.CompPool.Begin(ctx)
	if err != nil {
		return serverError(c, "reject competition", err)
	}
	defer tx.Rollback(ctx)

	var comp models.Competition
	err = tx.QueryRow(ctx, `
		SELECT id::text, title, slug, COALESCE(plan, 'pro'), COALESCE(organizer_name, ''),
		       COALESCE(organizer_email::text, ''), COALESCE(warden_email, '')
		FROM competition.competitions
		WHERE (id::text = $1 OR slug = $1) AND status <> 'trashed'
		FOR UPDATE
	`, c.Params("id")).Scan(&comp.ID, &comp.Title, &comp.Slug, &comp.Plan, &comp.OrganizerName,
		&comp.OrganizerEmail, &comp.WardenEmail)
	if errors.Is(err, pgx.ErrNoRows) {
		return c.Status(fiber.StatusNotFound).JSON(fiber.Map{"message": "Competition request not found"})
	}
	if err != nil {
		return serverError(c, "reject competition", err)
	}
	if strings.TrimSpace(comp.OrganizerEmail) == "" {
		comp.OrganizerEmail = strings.TrimSpace(comp.WardenEmail)
	}
	if comp.OrganizerEmail == "" {
		return badRequest(c, "This request has no organizer email to notify")
	}

	if _, err := tx.Exec(ctx, `
		UPDATE competition.competitions
		SET approval_status = 'rejected', status = 'rejected', rejection_reason = $2, updated_at = NOW()
		WHERE id = $1::uuid
	`, comp.ID, reason); err != nil {
		return serverError(c, "reject competition", err)
	}
	if _, err := tx.Exec(ctx, `
		INSERT INTO competition.moderation_actions
			(competition_id, registration_id, action_type, reason, created_by)
		VALUES ($1::uuid, NULL, 'reject', $2, $3::uuid)
	`, comp.ID, reason, actorID); err != nil {
		return serverError(c, "record rejection moderation action", err)
	}

	// Delivery happens before commit so an SMTP failure leaves the request unchanged
	// and the organizer can retry the rejection.
	if err := sendRejectionEmail(&comp, reason); err != nil {
		log.Printf("[Config Admin] reject competition email failed for %s: %v", comp.ID, err)
		return c.Status(fiber.StatusBadGateway).JSON(fiber.Map{"message": "Failed to send rejection email; the request was not rejected"})
	}
	if err := tx.Commit(ctx); err != nil {
		return serverError(c, "reject competition", err)
	}
	return c.JSON(fiber.Map{"message": "Competition request rejected", "rejectionReason": reason})
}

// DefaultHomepageCMS is served until an administrator saves content.
func DefaultHomepageCMS() fiber.Map {
	return fiber.Map{
		"id":      "homepage",
		"banner":  fiber.Map{"title": "ExoQuest 2026 Season 1", "active": true},
		"marquee": "Welcome to ExoQuest CTF Platform — Compete, Learn, Conquer",
		"heroSettings": fiber.Map{
			"title":      "ExoQuest Competitions",
			"subtitle":   "Compete, solve, and climb the leaderboard. Hacker Arena — Season 2026",
			"buttonText": "View Events",
			"buttonLink": "#competitions",
		},
		"rules": []any{
			"No flag sharing or collaboration across different teams.",
			"Do not attack the platform infrastructure, scoring server, or underlying clusters.",
			"Report zero-day bugs or infrastructure glitches directly to platform admins.",
		},
		"faqs": []any{
			fiber.Map{"q": "Can I compete individually?", "a": "Yes! Individual and team formats are supported based on competition parameters."},
			fiber.Map{"q": "How does dynamic decay scoring work?", "a": "Challenges start at max points and dynamically decay as more teams solve them, rewarding speed and novelty."},
		},
	}
}

const maxCMSBytes = 256 * 1024

// GetCompetitionCms returns the homepage CMS content.
// GET /api/admin/competitions-cms
// @Summary      Get Competitions Homepage CMS
// @Tags         admin competitions
// @Security     BearerAuth
// @Produce      json
// @Success      200 {object} map[string]interface{} "Success response"
// @Router       /admin/competitions-cms [get]
func GetCompetitionCms(c *fiber.Ctx) error {
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	var raw []byte
	err := database.CompPool.QueryRow(ctx, `SELECT content FROM competition.site_content WHERE key = 'homepage'`).Scan(&raw)
	if errors.Is(err, pgx.ErrNoRows) {
		return c.JSON(DefaultHomepageCMS())
	}
	if err != nil {
		return serverError(c, "load CMS content", err)
	}
	c.Set("Content-Type", "application/json")
	return c.Send(raw)
}

// UpdateCompetitionCms stores the homepage CMS content (a JSON object, max 256 KB).
// PUT /api/admin/competitions-cms
// @Summary      Update Competitions Homepage CMS
// @Tags         admin competitions
// @Security     BearerAuth
// @Accept       json
// @Produce      json
// @Param        request body map[string]interface{} true "Request payload"
// @Success      200 {object} map[string]interface{} "Success response"
// @Router       /admin/competitions-cms [put]
func UpdateCompetitionCms(c *fiber.Ctx) error {
	body := c.Body()
	if len(body) > maxCMSBytes {
		return c.Status(fiber.StatusRequestEntityTooLarge).JSON(fiber.Map{"message": "CMS content is too large"})
	}
	var doc map[string]any
	if err := json.Unmarshal(body, &doc); err != nil || doc == nil {
		return badRequest(c, "CMS content must be a JSON object")
	}
	doc["id"] = "homepage"
	doc["type"] = "homepage"
	doc["updatedAt"] = time.Now().UTC()
	normalized, _ := json.Marshal(doc)
	editor, _ := c.Locals("username").(string)

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	if _, err := database.CompPool.Exec(ctx, `
		INSERT INTO competition.site_content (key, content, updated_by, updated_at) VALUES ('homepage', $1::jsonb, $2, NOW())
		ON CONFLICT (key) DO UPDATE SET content = EXCLUDED.content, updated_by = EXCLUDED.updated_by, updated_at = NOW();
	`, string(normalized), editor); err != nil {
		return serverError(c, "save CMS settings", err)
	}
	return c.JSON(fiber.Map{"message": "Competitions CMS updated successfully", "data": doc})
}
