package competitions

import (
	"context"
	"fmt"
	"strings"
	"time"

	"github.com/ExoQuest/exoquest-competition-backend-go/internal/database"
	"github.com/ExoQuest/exoquest-competition-backend-go/internal/models"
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

func issueReporterFromContext(c *fiber.Ctx) (userID, username, role string) {
	userID, _ = c.Locals("userId").(string)
	username, _ = c.Locals("username").(string)
	role, _ = c.Locals("role").(string)
	if role == "" {
		role, _ = c.Locals("userRole").(string)
	}
	role = strings.ToLower(strings.TrimSpace(role))
	if username == "" {
		username = userID
	}
	if role == "" {
		role = "user"
	}
	return strings.TrimSpace(userID), username, role
}

// ReportIssue creates a new issue ticket (submitted by moderator, warden, or organizer)
// @Summary      Report Competition Issue
// @Tags         competitions issues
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
	userID, reporter, reporterRole := issueReporterFromContext(c)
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

	now := time.Now().UTC()

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	if database.CompPool == nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Competition database not connected"})
	}

	var compUUID string
	err := database.CompPool.QueryRow(ctx, `SELECT id::text FROM competition.competitions WHERE id::text = $1 OR slug = $1 LIMIT 1;`, compId).Scan(&compUUID)
	if err != nil {
		return c.Status(fiber.StatusNotFound).JSON(fiber.Map{"message": "Competition not found"})
	}

	issueID := uuid.New()
	issue := models.CompetitionIssue{
		ID:            issueID.String(),
		CompetitionID: compUUID,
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

	_, err = database.CompPool.Exec(ctx, `
		INSERT INTO competition.issues (
			id, competition_id, reported_by, role, title, description, category, severity, status, created_at, updated_at
		) VALUES (
			$1, $2::uuid, $3, $4, $5, $6, $7, $8, $9, $10, $11
		);
	`, issueID, compUUID, username, role, req.Title, req.Description, category, severity, "open", now, now)
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Failed to create issue report in database"})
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
// @Produce      json
// @Param        id path string true "Competition ID"
// @Success      200 {object} map[string]interface{} "Success response"
// @Router       /competitions/{id}/issues [get]
func GetCompetitionIssues(c *fiber.Ctx) error {
	compId := c.Params("id")
	if compId == "" {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "Competition ID is required"})
	}
	userID, _, viewerRole := issueReporterFromContext(c)
	if userID == "" {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"message": "Authentication required"})
	}
	hasAccess, comp, err := authorizeCompetitionStaff(c, compId, "organizer", "warden", "moderator")
	if err != nil {
		return c.Status(fiber.StatusNotFound).JSON(fiber.Map{"message": "Competition not found"})
	}
	if !hasAccess {
		return c.Status(fiber.StatusForbidden).JSON(fiber.Map{"message": "Access denied: Staff privileges required"})
	}

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	if database.CompPool == nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Database not connected"})
	}

	baseQuery := `
		SELECT id, competition_id, reported_by, role, title, description,
		       category, severity, status, COALESCE(resolution, ''), COALESCE(resolved_by, ''),
		       created_at, updated_at
		FROM competition.issues
		WHERE competition_id = $1::uuid
	`
	args := []any{comp.ID}
	argIdx := 2

	status := strings.TrimSpace(c.Query("status"))
	if status != "" {
		baseQuery += fmt.Sprintf(" AND status = $%d", argIdx)
		args = append(args, status)
		argIdx++
	}

	category := strings.TrimSpace(c.Query("category"))
	if category != "" {
		baseQuery += fmt.Sprintf(" AND category = $%d", argIdx)
		args = append(args, category)
		argIdx++
	}

	baseQuery += " ORDER BY created_at DESC;"

	rows, err := database.CompPool.Query(ctx, baseQuery, args...)
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Failed to fetch issues"})
	}
	defer rows.Close()

	issues := make([]models.CompetitionIssue, 0)
	for rows.Next() {
		var is models.CompetitionIssue
		if err := rows.Scan(
			&is.ID, &is.CompetitionID, &is.ReportedBy, &is.Role, &is.Title, &is.Description,
			&is.Category, &is.Severity, &is.Status, &is.Resolution, &is.ResolvedBy,
			&is.CreatedAt, &is.UpdatedAt,
		); err == nil {
			issues = append(issues, is)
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
	userRole, _ := c.Locals("role").(string)
	if userRole == "" {
		userRole, _ = c.Locals("userRole").(string)
	}
	if userID == "" || userRole == "" {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"message": "Authentication required"})
	}
	if !strings.EqualFold(userRole, "admin") && !strings.EqualFold(userRole, "superadmin") &&
		!strings.EqualFold(userRole, "organizer") && !strings.EqualFold(userRole, "warden") &&
		!strings.EqualFold(userRole, "moderator") && !strings.EqualFold(userRole, "event_moderator") {
		return c.Status(fiber.StatusForbidden).JSON(fiber.Map{"message": "Staff privileges required"})
	}

	var req UpdateIssueRequest
	if err := c.BodyParser(&req); err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "Invalid request body"})
	}

	status := strings.TrimSpace(req.Status)
	if status == "" {
		status = "investigating"
	}

	resolver, _ := c.Locals("username").(string)
	if resolver == "" {
		resolver = "staff"
	}

	hasAccess, comp, err := authorizeCompetitionStaff(c, compId, "organizer", "warden")
	if err != nil {
		return c.Status(fiber.StatusNotFound).JSON(fiber.Map{"message": "Competition not found"})
	}
	if !hasAccess {
		return c.Status(fiber.StatusForbidden).JSON(fiber.Map{"message": "Access denied: Staff privileges required"})
	}

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	if database.CompPool == nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Database not connected"})
	}

	cmdTag, err := database.CompPool.Exec(ctx, `
		UPDATE competition.issues
		SET status = $1, resolution = $2, resolved_by = $3, updated_at = $4
		WHERE id::text = $5 AND competition_id = $6::uuid;
	`, status, req.Resolution, resolver, time.Now().UTC(), issueId, comp.ID)
	if err != nil || cmdTag.RowsAffected() == 0 {
		return c.Status(fiber.StatusNotFound).JSON(fiber.Map{"message": "Issue not found or update failed"})
	}

	return c.JSON(fiber.Map{
		"success": true,
		"message": "Issue updated successfully",
	})
}
