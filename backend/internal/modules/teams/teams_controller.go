package teams

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/ExoQuest/exoquest-competition-backend-go/internal/models"
	"github.com/ExoQuest/exoquest-competition-backend-go/internal/modules/notifications"
	"github.com/ExoQuest/exoquest-competition-backend-go/internal/repository/postgres"
	ws "github.com/ExoQuest/exoquest-competition-backend-go/internal/websocket"
	"github.com/gofiber/fiber/v2"
)

type CreateTeamRequest struct {
	Name          string `json:"name"`
	Password      string `json:"password"`
	CompetitionID string `json:"competitionId,omitempty"`
	Description   string `json:"description,omitempty"`
}

type JoinCredentialsRequest struct {
	TeamName      string `json:"teamName"`
	Name          string `json:"name,omitempty"`
	Password      string `json:"password"`
	CompetitionID string `json:"competitionId,omitempty"`
}

var teamRepo = postgres.NewTeamRepository()

// GetMyTeam godoc
// @Summary      Get Current User's Team
// @Description  Retrieves team roster and metadata for the current user
// @Tags         teams
// @Security     BearerAuth
// @Produce      json
// @Success      200 {object} map[string]interface{} "Team details"
// @Router       /teams/my [get]
func GetMyTeam(c *fiber.Ctx) error {
	userID, ok := c.Locals("userId").(string)
	if !ok || userID == "" {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"message": "Authentication required"})
	}

	compID := c.Params("competitionId")
	if compID == "" {
		compID = c.Query("competitionId")
	}

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	team, err := teamRepo.GetMyTeam(ctx, userID, compID)
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Failed to load team"})
	}
	if team == nil {
		return c.JSON(nil)
	}

	return c.JSON(team)
}

// GetTeams godoc
// @Summary      List All Teams
// @Description  Retrieves all registered teams
// @Tags         teams
// @Produce      json
// @Success      200 {object} map[string]interface{} "Teams list"
// @Router       /teams [get]
func GetTeams(c *fiber.Ctx) error {
	compID := c.Query("competitionId")
	limit := c.QueryInt("limit", 50)
	if limit <= 0 || limit > 100 {
		limit = 100
	}

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	teamsList, err := teamRepo.GetTeams(ctx, compID, limit)
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Failed to fetch teams"})
	}

	return c.JSON(teamsList)
}

// GetTeamByID godoc
// @Summary      Get Team Details by ID
// @Description  Retrieves a team roster, avatar, and captain details
// @Tags         teams
// @Produce      json
// @Param        id path string true "Team ID"
// @Success      200 {object} map[string]interface{} "Team information"
// @Failure      404 {object} map[string]string "Not found"
// @Router       /teams/{id} [get]
func GetTeamByID(c *fiber.Ctx) error {
	id := c.Params("id")
	if id == "" {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "Team ID required"})
	}

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	team, err := teamRepo.GetTeamByID(ctx, id)
	if err != nil {
		if errors.Is(err, postgres.ErrTeamNotFound) {
			return c.Status(fiber.StatusNotFound).JSON(fiber.Map{"message": "Team not found"})
		}
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Failed to fetch team"})
	}

	return c.JSON(team)
}

// CreateTeam godoc
// @Summary      Create New Team
// @Description  Registers a new team and assigns current user as captain
// @Tags         teams
// @Security     BearerAuth
// @Accept       json
// @Produce      json
// @Success      201 {object} map[string]interface{} "Team created"
// @Router       /teams [post]
func CreateTeam(c *fiber.Ctx) error {
	var req CreateTeamRequest
	if err := c.BodyParser(&req); err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "Valid team name is required"})
	}
	return createTeam(c, req)
}

// CreateCompetitionTeam creates a team scoped to the competition in the URL.
// @Summary      Create Team in Competition
// @Tags         teams
// @Security     BearerAuth
// @Accept       json
// @Produce      json
// @Param        id path string true "Competition ID"
// @Param        request body map[string]interface{} true "Request payload"
// @Success      200 {object} map[string]interface{} "Success response"
// @Router       /competitions/{id}/teams [post]
func CreateCompetitionTeam(c *fiber.Ctx) error {
	var req CreateTeamRequest
	if err := c.BodyParser(&req); err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "Valid team name is required"})
	}
	req.CompetitionID = c.Params("id")
	return createTeam(c, req)
}

func createTeam(c *fiber.Ctx, req CreateTeamRequest) error {
	userID, ok := c.Locals("userId").(string)
	if !ok || userID == "" {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"message": "Authentication required"})
	}
	username, _ := c.Locals("username").(string)
	if username == "" {
		username = "Captain"
	}

	if strings.TrimSpace(req.Name) == "" {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "Valid team name is required"})
	}

	if len(req.Password) < 6 {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "Password must be at least 6 characters"})
	}

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	newTeam, err := teamRepo.CreateTeam(ctx, req.Name, req.Description, req.Password, userID, username, req.CompetitionID)
	if err != nil {
		if errors.Is(err, postgres.ErrCompetitionNotFound) {
			return c.Status(fiber.StatusNotFound).JSON(fiber.Map{"message": "Competition not found"})
		}
		if errors.Is(err, postgres.ErrAlreadyInTeam) {
			return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "You are already in a team for this competition"})
		}
		if errors.Is(err, postgres.ErrTeamNameTaken) {
			return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "Team name already taken"})
		}
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": err.Error()})
	}

	return c.Status(fiber.StatusCreated).JSON(newTeam)
}

// JoinByCredentials godoc
// @Summary      Join Team via Name and Password
// @Description  Joins a team using its invitation credentials
// @Tags         teams
// @Security     BearerAuth
// @Accept       json
// @Produce      json
// @Success      200 {object} map[string]interface{} "Joined successfully"
// @Router       /teams/join-by-credentials [post]
func JoinByCredentials(c *fiber.Ctx) error {
	var req JoinCredentialsRequest
	if err := c.BodyParser(&req); err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "Team name and password are required"})
	}
	if strings.TrimSpace(req.TeamName) == "" {
		req.TeamName = req.Name
	}
	return joinTeam(c, req)
}

// JoinCompetitionTeam joins a team scoped to the competition in the URL.
// @Summary      Join Team in Competition
// @Tags         teams
// @Security     BearerAuth
// @Accept       json
// @Produce      json
// @Param        id path string true "Competition ID"
// @Param        request body map[string]interface{} true "Request payload"
// @Success      200 {object} map[string]interface{} "Success response"
// @Router       /competitions/{id}/teams/join [post]
func JoinCompetitionTeam(c *fiber.Ctx) error {
	var req JoinCredentialsRequest
	if err := c.BodyParser(&req); err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "Team name and password are required"})
	}
	if strings.TrimSpace(req.TeamName) == "" {
		req.TeamName = req.Name
	}
	req.CompetitionID = c.Params("id")
	return joinTeam(c, req)
}

func joinTeam(c *fiber.Ctx, req JoinCredentialsRequest) error {
	userID, ok := c.Locals("userId").(string)
	if !ok || userID == "" {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"message": "Authentication required"})
	}
	username, _ := c.Locals("username").(string)
	if username == "" {
		username = "Member"
	}

	if strings.TrimSpace(req.TeamName) == "" || req.Password == "" {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "Team name and password are required"})
	}

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	teamID, actualTeamName, err := teamRepo.JoinByCredentials(ctx, req.TeamName, req.Password, userID, username, req.CompetitionID)
	if err != nil {
		if errors.Is(err, postgres.ErrCompetitionNotFound) {
			return c.Status(fiber.StatusNotFound).JSON(fiber.Map{"message": "Competition not found"})
		}
		if errors.Is(err, postgres.ErrTeamNotFound) {
			return c.Status(fiber.StatusNotFound).JSON(fiber.Map{"message": "Team not found. Check the team name and password."})
		}
		if errors.Is(err, postgres.ErrIncorrectPassword) {
			return c.Status(fiber.StatusForbidden).JSON(fiber.Map{"message": "Incorrect team password."})
		}
		if errors.Is(err, postgres.ErrAlreadyInTeam) {
			return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "You already have a team for this competition. Leave it first."})
		}
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Failed to join team"})
	}

	team, _ := teamRepo.GetTeamByID(ctx, teamID)
	notifyTeamJoin(ctx, team, username, userID)

	return c.JSON(fiber.Map{
		"message":  "Joined team successfully",
		"teamId":   teamID,
		"teamName": actualTeamName,
		"team":     team,
	})
}

func notifyTeamJoin(ctx context.Context, team *models.Team, username, joiningUserID string) {
	if team == nil || team.OwnerID == "" || team.OwnerID == joiningUserID {
		return
	}
	notification, err := notifications.DefaultStore.Create(ctx, notifications.Notification{
		UserID:   team.OwnerID,
		Type:     "team-join",
		Category: "team",
		Title:    "New teammate joined",
		Message:  fmt.Sprintf("%s joined team %s.", username, team.Name),
	})
	if err != nil {
		return
	}
	ws.GlobalHub.BroadcastToUser(team.OwnerID, "notification:new", notification)
}

// LeaveTeam godoc
// @Summary      Leave Team
// @Description  Removes current user from the specified team
// @Tags         teams
// @Security     BearerAuth
// @Produce      json
// @Param        id path string true "Team ID"
// @Success      200 {object} map[string]string "Left team successfully"
// @Router       /teams/{id}/leave [post]
func LeaveTeam(c *fiber.Ctx) error {
	return leaveTeam(c, c.Params("id"))
}

// LeaveCompetitionTeam leaves a team, verifying it belongs to the competition in the URL.
// @Summary      Leave Competition Team
// @Tags         teams
// @Security     BearerAuth
// @Produce      json
// @Param        id path string true "Competition ID"
// @Param        teamId path string true "Team ID"
// @Success      200 {object} map[string]interface{} "Success response"
// @Router       /competitions/{id}/teams/{teamId}/leave [post]
func LeaveCompetitionTeam(c *fiber.Ctx) error {
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	resolvedCompID, err := teamRepo.ResolveCompetitionID(ctx, c.Params("id"))
	if err != nil {
		if errors.Is(err, postgres.ErrCompetitionNotFound) {
			return c.Status(fiber.StatusNotFound).JSON(fiber.Map{"message": "Competition not found"})
		}
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Failed to leave team"})
	}

	team, err := teamRepo.GetTeamByID(ctx, c.Params("teamId"))
	if err != nil || team == nil || team.CompetitionID != resolvedCompID {
		return c.Status(fiber.StatusNotFound).JSON(fiber.Map{"message": "Team not found in this competition"})
	}

	return leaveTeam(c, team.ID)
}

// LeaveMyCompetitionTeam leaves the current user's team for the competition in the URL.
// @Summary      Leave My Team in Competition
// @Tags         teams
// @Security     BearerAuth
// @Produce      json
// @Param        id path string true "Competition ID"
// @Success      200 {object} map[string]interface{} "Success response"
// @Router       /competitions/{id}/teams/my/leave [post]
func LeaveMyCompetitionTeam(c *fiber.Ctx) error {
	userID, ok := c.Locals("userId").(string)
	if !ok || userID == "" {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"message": "Authentication required"})
	}

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	resolvedCompID, err := teamRepo.ResolveCompetitionID(ctx, c.Params("id"))
	if err != nil {
		if errors.Is(err, postgres.ErrCompetitionNotFound) {
			return c.Status(fiber.StatusNotFound).JSON(fiber.Map{"message": "Competition not found"})
		}
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Failed to leave team"})
	}

	team, err := teamRepo.GetMyTeam(ctx, userID, resolvedCompID)
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Failed to leave team"})
	}
	if team == nil {
		return c.Status(fiber.StatusNotFound).JSON(fiber.Map{"message": "You are not in a team for this competition"})
	}

	return leaveTeam(c, team.ID)
}

func leaveTeam(c *fiber.Ctx, teamID string) error {
	userID, ok := c.Locals("userId").(string)
	if !ok || userID == "" {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"message": "Authentication required"})
	}
	if strings.TrimSpace(teamID) == "" {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "Team ID required"})
	}

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	disbanded, newOwnerID, err := teamRepo.LeaveTeam(ctx, teamID, userID)
	if err != nil {
		if errors.Is(err, postgres.ErrNotTeamMember) {
			return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "You are not a member of this team"})
		}
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Failed to leave team"})
	}

	if disbanded {
		return c.JSON(fiber.Map{"message": "Team disbanded (no remaining members)"})
	}
	if newOwnerID != "" {
		return c.JSON(fiber.Map{
			"message":    "Ownership transferred successfully",
			"newOwnerID": newOwnerID,
		})
	}

	return c.JSON(fiber.Map{"message": "Left team successfully"})
}
