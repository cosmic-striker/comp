package warden

import (
	"context"
	"fmt"
	"strings"
	"time"

	"github.com/ExoQuest/exoquest-competition-config-backend-go/internal/database"
	"github.com/ExoQuest/exoquest-competition-config-backend-go/internal/models"
	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"
)

type CreateIssueRequest struct {
	Title       string `json:"title"`
	Description string `json:"description"`
	Category    string `json:"category"` // challenge_glitch | suspected_cheating | platform_error | dispute | other
	Severity    string `json:"severity"` // low | medium | high | critical
}

type UpdateIssueRequest struct {
	Status     string `json:"status"` // open | investigating | resolved | dismissed
	Resolution string `json:"resolution"`
	Escalate   bool   `json:"escalate"`
}

func isIssueStaffRole(role string) bool {
	switch strings.ToLower(strings.TrimSpace(role)) {
	case "admin", "superadmin", "organizer", "warden", "moderator", "event_moderator":
		return true
	}
	return false
}

func issueResponse(issue models.CompetitionIssue, staff bool) any {
	if staff {
		return issue
	}
	return fiber.Map{
		"id":            issue.ID,
		"competitionId": issue.CompetitionID,
		"title":         issue.Title,
		"description":   issue.Description,
		"category":      issue.Category,
		"severity":      issue.Severity,
		"status":        issue.Status,
		"resolution":    issue.Resolution,
		"createdAt":     issue.CreatedAt,
		"updatedAt":     issue.UpdatedAt,
	}
}

func issueReporterFromContext(c *fiber.Ctx) (userID, username, role, email string) {
	userID, _ = c.Locals("userId").(string)
	username, _ = c.Locals("username").(string)
	role, _ = c.Locals("role").(string)
	if role == "" {
		role, _ = c.Locals("userRole").(string)
	}
	email, _ = c.Locals("email").(string)
	if email == "" {
		email, _ = c.Locals("userEmail").(string)
	}
	role = strings.ToLower(strings.TrimSpace(role))
	if username == "" {
		username = email
	}
	if username == "" {
		username = userID
	}
	if role == "" {
		role = "user"
	}
	return strings.TrimSpace(userID), username, role, email
}

// ReportIssue creates a new issue ticket (submitted by moderator, warden, or organizer)
// @Summary      Report Competition Issue
// @Tags         competitions issues
// @Security     BearerAuth
// @Accept       json
// @Produce      json
// @Param        id path string true "Competition ID"
// @Param        request body map[string]interface{} true "Request payload"
// @Success      200 {object} map[string]interface{} "Success response"
// @Router       /competitions/{id}/issues [post]
func ReportIssue(c *fiber.Ctx) error {
	compId := c.Params("id")
	if compId == "" {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "Competition ID is required"})
	}
	userID, reporter, reporterRole, _ := issueReporterFromContext(c)
	if userID == "" {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"message": "Authentication required"})
	}

	var req CreateIssueRequest
	if err := c.BodyParser(&req); err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "Invalid request body"})
	}

	req.Title = strings.TrimSpace(req.Title)
	req.Description = strings.TrimSpace(req.Description)
	if req.Title == "" || req.Description == "" {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "Title and description are required"})
	}

	category := strings.TrimSpace(req.Category)
	if category == "" {
		category = "other"
	}

	severity := strings.TrimSpace(req.Severity)
	if severity == "" {
		severity = "medium"
	}

	// Reporter identity comes only from the authenticated context.
	username := reporter
	role := reporterRole

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	// Resolve competition ID
	var resolvedCompID string
	err := database.CompPool.QueryRow(ctx, "SELECT id::text FROM competition.competitions WHERE id::text = $1 OR slug = $1 LIMIT 1", compId).Scan(&resolvedCompID)
	if err != nil {
		if _, parseErr := uuid.Parse(compId); parseErr == nil {
			resolvedCompID = compId
		} else {
			return c.Status(fiber.StatusNotFound).JSON(fiber.Map{"message": "Competition not found"})
		}
	}

	now := time.Now().UTC()
	issue := models.CompetitionIssue{
		ID:            uuid.NewString(),
		CompetitionID: resolvedCompID,
		ReportedBy:    username,
		Role:          role,
		Title:         req.Title,
		Description:   req.Description,
		Category:      category,
		Severity:      severity,
		Status:        "open",
		CreatedAt:     now,
		UpdatedAt:     now,
	}

	insertSQL := `
		INSERT INTO competition.issues (
			id, competition_id, reported_by, role, title, description,
			category, severity, status, created_at, updated_at
		) VALUES (
			$1, $2, $3, $4, $5, $6,
			$7, $8, $9, $10, $11
		);
	`
	_, err = database.CompPool.Exec(
		ctx, insertSQL,
		issue.ID, issue.CompetitionID, issue.ReportedBy, issue.Role, issue.Title, issue.Description,
		issue.Category, issue.Severity, issue.Status, issue.CreatedAt, issue.UpdatedAt,
	)
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Failed to create issue report: " + err.Error()})
	}

	return c.Status(fiber.StatusCreated).JSON(fiber.Map{
		"success": true,
		"message": "Issue reported successfully. Tournament staff notified.",
		"issue":   issueResponse(issue, isIssueStaffRole(role)),
	})
}

// GetCompetitionIssues returns all issues for a competition, with optional status and category filters
// @Summary      List Competition Issues
// @Tags         competitions issues
// @Security     BearerAuth
// @Produce      json
// @Param        id path string true "Competition ID"
// @Success      200 {object} map[string]interface{} "Success response"
// @Router       /competitions/{id}/issues [get]
func GetCompetitionIssues(c *fiber.Ctx) error {
	compId := c.Params("id")
	if compId == "" {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "Competition ID is required"})
	}
	userID, _, viewerRole, _ := issueReporterFromContext(c)
	if userID == "" {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"message": "Authentication required"})
	}
	hasAccess, comp, err := CheckWardenOrStaffAccessWithContext(c, compId, "organizer", "warden", "moderator")
	if err != nil {
		return c.Status(fiber.StatusNotFound).JSON(fiber.Map{"message": "Competition not found"})
	}
	if !hasAccess {
		return c.Status(fiber.StatusForbidden).JSON(fiber.Map{"message": "Access denied: Staff privileges required"})
	}

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	baseQuery := `
		SELECT 
			id::text, competition_id::text, reported_by, role, title, description,
			category, severity, status, COALESCE(resolution, ''), COALESCE(resolved_by, ''),
			COALESCE(replied_by, ''), escalated_to_warden, escalated_at, created_at, updated_at
		FROM competition.issues
		WHERE competition_id = $1::uuid
	`
	args := []any{comp.ID}
	argIdx := 2

	if status := strings.TrimSpace(c.Query("status")); status != "" {
		baseQuery += fmt.Sprintf(" AND status = $%d", argIdx)
		args = append(args, status)
		argIdx++
	}
	if category := strings.TrimSpace(c.Query("category")); category != "" {
		baseQuery += fmt.Sprintf(" AND category = $%d", argIdx)
		args = append(args, category)
		argIdx++
	}

	baseQuery += " ORDER BY created_at DESC;"

	rows, err := database.CompPool.Query(ctx, baseQuery, args...)
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Failed to fetch issues: " + err.Error()})
	}
	defer rows.Close()

	issues := make([]models.CompetitionIssue, 0)
	for rows.Next() {
		var item models.CompetitionIssue
		var escalatedAt *time.Time
		if err := rows.Scan(
			&item.ID,
			&item.CompetitionID,
			&item.ReportedBy,
			&item.Role,
			&item.Title,
			&item.Description,
			&item.Category,
			&item.Severity,
			&item.Status,
			&item.Resolution,
			&item.ResolvedBy,
			&item.RepliedBy,
			&item.EscalatedToWarden,
			&escalatedAt,
			&item.CreatedAt,
			&item.UpdatedAt,
		); err == nil {
			item.EscalatedAt = escalatedAt
			issues = append(issues, item)
		}
	}

	staffViewer := isIssueStaffRole(viewerRole)
	responseIssues := make([]any, 0, len(issues))
	for _, issue := range issues {
		responseIssues = append(responseIssues, issueResponse(issue, staffViewer))
	}
	return c.JSON(fiber.Map{
		"success": true,
		"count":   len(issues),
		"issues":  responseIssues,
	})
}

// UpdateCompetitionIssue updates an issue status and resolution (warden or organizer)
// @Summary      Update Competition Issue
// @Tags         competitions issues
// @Security     BearerAuth
// @Accept       json
// @Produce      json
// @Param        id path string true "Competition ID"
// @Param        issueId path string true "Issue ID"
// @Param        request body map[string]interface{} true "Request payload"
// @Success      200 {object} map[string]interface{} "Success response"
// @Router       /competitions/{id}/issues/{issueId} [patch]
func UpdateCompetitionIssue(c *fiber.Ctx) error {
	compId := c.Params("id")
	issueId := c.Params("issueId")
	if compId == "" || issueId == "" {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "Competition ID and Issue ID are required"})
	}

	userID, _ := c.Locals("userId").(string)
	if userID == "" {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"message": "Authentication required"})
	}

	var req UpdateIssueRequest
	if err := c.BodyParser(&req); err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "Invalid request body"})
	}

	hasAccess, comp, err := CheckWardenOrStaffAccessWithContext(c, compId, "organizer", "warden")
	if err != nil {
		return c.Status(fiber.StatusNotFound).JSON(fiber.Map{"message": "Competition not found"})
	}
	if !hasAccess {
		return c.Status(fiber.StatusForbidden).JSON(fiber.Map{"message": "Access denied: Staff privileges required"})
	}

	status := strings.TrimSpace(req.Status)
	if status == "" {
		status = "investigating"
	}

	resolver, _ := c.Locals("username").(string)
	if resolver == "" {
		resolver = "staff"
	}

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	updateSQL := `
		UPDATE competition.issues
		SET status = $1,
			resolution = $2,
			resolved_by = $3,
			escalated_to_warden = CASE WHEN $4::boolean THEN true ELSE escalated_to_warden END,
			escalated_at = CASE WHEN $4::boolean THEN NOW() ELSE escalated_at END,
			updated_at = NOW()
		WHERE id::text = $5 AND competition_id = $6::uuid;
	`

	res, err := database.CompPool.Exec(ctx, updateSQL, status, req.Resolution, resolver, req.Escalate, issueId, comp.ID)
	if err != nil || res.RowsAffected() == 0 {
		return c.Status(fiber.StatusNotFound).JSON(fiber.Map{"message": "Issue not found or update failed"})
	}

	return c.JSON(fiber.Map{
		"success": true,
		"message": "Issue updated successfully",
	})
}
