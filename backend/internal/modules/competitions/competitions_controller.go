package competitions

import (
	"context"
	"errors"
	"strings"
	"time"

	"github.com/ExoQuest/exoquest-competition-backend-go/internal/database"
	"github.com/ExoQuest/exoquest-competition-backend-go/internal/models"
	"github.com/ExoQuest/exoquest-competition-backend-go/internal/repository/postgres"
	"github.com/gofiber/fiber/v2"
	"encoding/json"
)

type SubmitCompetitionFlagRequest struct {
	ChallengeID string `json:"challengeId"`
	Flag        string `json:"flag"`
}

type RegisterCompetitionTeamRequest struct {
	TeamID string `json:"teamId"`
}

var compRepo = postgres.NewCompetitionRepository()
var teamRepo = postgres.NewTeamRepository()

// GetCompetitionRepository returns the singleton repository
func GetCompetitionRepository() *postgres.CompetitionRepository {
	return compRepo
}

// ComputeScoreboard is exported for background websocket updates
func ComputeScoreboard(ctx context.Context, compID string) ([]models.ScoreboardEntry, []models.Solve, error) {
	return compRepo.ComputeScoreboard(ctx, compID)
}

// GetCompetitions godoc
// @Summary      List Competitions
// @Description  Retrieves all active, past, and upcoming CTF competitions
// @Tags         competitions
// @Produce      json
// @Success      200 {object} map[string]interface{} "Competitions list"
// @Router       /competitions [get]
func GetCompetitions(c *fiber.Ctx) error {
	c.Set("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0")
	c.Set("Pragma", "no-cache")
	c.Set("Expires", "0")

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	limit := c.QueryInt("limit", 50)
	if limit <= 0 || limit > 100 {
		limit = 100
	}

	comps, err := compRepo.GetCompetitions(ctx, limit)
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Failed to fetch competitions"})
	}

	return c.JSON(comps)
}

// GetCompetitionByID godoc
// @Summary      Get Competition Details
// @Description  Retrieves details of a competition by ID
// @Tags         competitions
// @Produce      json
// @Param        id path string true "Competition ID"
// @Success      200 {object} map[string]interface{} "Competition details"
// @Failure      404 {object} map[string]string "Not found"
// @Router       /competitions/{id} [get]
func GetCompetitionByID(c *fiber.Ctx) error {
	id := c.Params("id")
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	comp, err := compRepo.GetCompetitionByID(ctx, id)
	if err != nil {
		if errors.Is(err, postgres.ErrCompetitionNotFound) {
			return c.Status(fiber.StatusNotFound).JSON(fiber.Map{"message": "Competition not found"})
		}
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Failed to fetch competition"})
	}

	// 1. Fetch active challenges (strictly strip out sensitive flags)
	challenges := make([]fiber.Map, 0)
	if database.CompPool != nil {
		chalRows, err := database.CompPool.Query(ctx, `
			SELECT c.id, c.slug, c.title, c.category,
			       COALESCE(cv.description_markdown, ''),
			       COALESCE(cv.difficulty, 'MEDIUM'),
			       COALESCE(cv.base_points, 100),
			       COALESCE(cv.version_number, 1)
			FROM competition.challenges c
			LEFT JOIN LATERAL (
				SELECT description_markdown, difficulty, base_points, version_number
				FROM competition.challenge_versions
				WHERE challenge_id = c.id
				ORDER BY version_number DESC
				LIMIT 1
			) cv ON true
			WHERE (c.competition_id::text = $1 OR c.competition_id IN (SELECT id FROM competition.competitions WHERE slug = $2))
			  AND c.status = 'ACTIVE'
			ORDER BY c.display_order ASC, c.created_at ASC;
		`, comp.ID, id)
		if err == nil {
			defer chalRows.Close()
			for chalRows.Next() {
				var chID, chSlug, chTitle, chCat, chDesc, chDiff string
				var chPoints, chVer int
				if err := chalRows.Scan(&chID, &chSlug, &chTitle, &chCat, &chDesc, &chDiff, &chPoints, &chVer); err == nil {
					challenges = append(challenges, fiber.Map{
						"id":             chID,
						"slug":           chSlug,
						"title":          chTitle,
						"category":       chCat,
						"description":    chDesc,
						"difficulty":     chDiff,
						"points":         chPoints,
						"currentVersion": chVer,
						"active":         true,
					})
				}
			}
		}
	}

	// 2. Fetch announcements
	announcements := make([]fiber.Map, 0)
	if database.CompPool != nil {
		annRows, err := database.CompPool.Query(ctx, `
			SELECT id, title, body_markdown, published_at
			FROM competition.announcements
			WHERE (competition_id::text = $1 OR competition_id IN (SELECT id FROM competition.competitions WHERE slug = $2))
			ORDER BY published_at DESC;
		`, comp.ID, id)
		if err == nil {
			defer annRows.Close()
			for annRows.Next() {
				var annID, annTitle, annBody string
				var pubAt time.Time
				if err := annRows.Scan(&annID, &annTitle, &annBody, &pubAt); err == nil {
					announcements = append(announcements, fiber.Map{
						"id":        annID,
						"title":     annTitle,
						"content":   annBody,
						"createdAt": pubAt.Format(time.RFC3339),
					})
				}
			}
		}
	}

	// 3. Solves summary
	var solvesCount int64
	if database.CompPool != nil {
		_ = database.CompPool.QueryRow(ctx, `
			SELECT COUNT(*) FROM competition.solves
			WHERE competition_id::text = $1 OR competition_id IN (SELECT id FROM competition.competitions WHERE slug = $2);
		`, comp.ID, id).Scan(&solvesCount)
	}

	// 4. Teams count
	var teamsCount int64
	if database.CompPool != nil {
		_ = database.CompPool.QueryRow(ctx, `
			SELECT COUNT(*) FROM competition.teams
			WHERE competition_id::text = $1 OR competition_id IN (SELECT id FROM competition.competitions WHERE slug = $2);
		`, comp.ID, id).Scan(&teamsCount)
	}

	// Convert comp to map and augment with challenges, announcements, and stats
	b, _ := json.Marshal(comp)
	var compMap fiber.Map
	_ = json.Unmarshal(b, &compMap)

	compMap["challenges"] = challenges
	compMap["announcements"] = announcements
	compMap["totalSolves"] = solvesCount
	compMap["totalTeams"] = teamsCount
	compMap["teamBased"] = (comp.ParticipationType == "team")
	compMap["competitionType"] = comp.ParticipationType

	return c.JSON(compMap)
}

// GetScoreboard godoc
// @Summary      Get Competition Scoreboard
// @Description  Retrieves live rank, score, and solve timeline for competition
// @Tags         competitions
// @Produce      json
// @Param        id path string true "Competition ID"
// @Success      200 {object} map[string]interface{} "Live scoreboard"
// @Router       /competitions/{id}/scoreboard [get]
func GetScoreboard(c *fiber.Ctx) error {
	id := c.Params("id")
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	ranked, _, err := compRepo.ComputeScoreboard(ctx, id)
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Failed to fetch scoreboard"})
	}

	return c.JSON(ranked)
}

// RegisterCompetition godoc
// @Summary      Register Solo Participant
// @Description  Registers current authenticated user for a competition
// @Tags         competitions
// @Security     BearerAuth
// @Produce      json
// @Param        id path string true "Competition ID"
// @Success      200 {object} map[string]string "Registered successfully"
// @Failure      400 {object} map[string]string "Already registered or closed"
// @Router       /competitions/{id}/register [post]
func RegisterCompetition(c *fiber.Ctx) error {
	id := c.Params("id")
	userID, ok := c.Locals("userId").(string)
	if !ok || userID == "" {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"message": "Authentication required"})
	}
	username, _ := c.Locals("username").(string)
	if username == "" {
		username = "Participant"
	}

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	compID, err := compRepo.RegisterIndividual(ctx, id, userID, username)
	if err != nil {
		if errors.Is(err, postgres.ErrCompetitionNotFound) {
			return c.Status(fiber.StatusNotFound).JSON(fiber.Map{"message": "Competition not found"})
		}
		if errors.Is(err, postgres.ErrCompetitionEnded) {
			return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "Competition has ended"})
		}
		if errors.Is(err, postgres.ErrAlreadyRegistered) {
			return c.Status(fiber.StatusConflict).JSON(fiber.Map{"message": "Already registered for this competition"})
		}
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Failed to register"})
	}

	return c.JSON(fiber.Map{"message": "Registered successfully", "competitionId": compID})
}

// RegisterCompetitionTeam godoc
// @Summary      Register Team in Competition
// @Description  Registers a team for a team-based competition
// @Tags         competitions
// @Security     BearerAuth
// @Produce      json
// @Param        id path string true "Competition ID"
// @Success      200 {object} map[string]string "Team registered"
// @Router       /competitions/{id}/register-team [post]
func RegisterCompetitionTeam(c *fiber.Ctx) error {
	id := c.Params("id")
	userID, ok := c.Locals("userId").(string)
	if !ok || userID == "" {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"message": "Authentication required"})
	}

	var req RegisterCompetitionTeamRequest
	if err := c.BodyParser(&req); err != nil || strings.TrimSpace(req.TeamID) == "" {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "teamId is required"})
	}

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	compID, err := compRepo.RegisterTeamInCompetition(ctx, id, req.TeamID, userID)
	if err != nil {
		if errors.Is(err, postgres.ErrCompetitionNotFound) {
			return c.Status(fiber.StatusNotFound).JSON(fiber.Map{"message": "Competition not found"})
		}
		if errors.Is(err, postgres.ErrCompetitionEnded) {
			return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "Competition has ended"})
		}
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Failed to register team"})
	}

	return c.JSON(fiber.Map{"message": "Team registered successfully", "competitionId": compID})
}

// SubmitCompetitionFlag godoc
// @Summary      Submit Flag in Competition
// @Description  Submits a flag during an active competition event
// @Tags         competitions
// @Security     BearerAuth
// @Accept       json
// @Produce      json
// @Param        id path string true "Competition ID"
// @Success      200 {object} map[string]interface{} "Submission result"
// @Router       /competitions/{id}/submit [post]
func SubmitCompetitionFlag(c *fiber.Ctx) error {
	id := c.Params("id")
	userID, ok := c.Locals("userId").(string)
	if !ok || userID == "" {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"message": "Authentication required"})
	}
	username, _ := c.Locals("username").(string)
	if username == "" {
		username = "Participant"
	}

	var req SubmitCompetitionFlagRequest
	if err := c.BodyParser(&req); err != nil || strings.TrimSpace(req.Flag) == "" || strings.TrimSpace(req.ChallengeID) == "" {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "Challenge ID and Flag are required"})
	}

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	result, err := compRepo.SubmitFlag(ctx, id, req.ChallengeID, req.Flag, userID, username, c.IP(), c.Get("User-Agent"))
	if err != nil {
		if errors.Is(err, postgres.ErrCompetitionNotFound) {
			return c.Status(fiber.StatusNotFound).JSON(fiber.Map{"message": "Competition not found"})
		}
		if errors.Is(err, postgres.ErrChallengeNotFound) {
			return c.Status(fiber.StatusNotFound).JSON(fiber.Map{"message": "Challenge not found in this competition"})
		}
		if errors.Is(err, postgres.ErrAlreadySolved) {
			return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "You have already solved this challenge", "solved": true})
		}
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Failed to record solve: " + err.Error()})
	}

	return c.JSON(result)
}

// GetCompetitionParticipants godoc
// @Summary      List Competition Participants
// @Description  Retrieves enrolled individual participants
// @Tags         competitions
// @Produce      json
// @Param        id path string true "Competition ID"
// @Success      200 {object} map[string]interface{} "Participants list"
// @Router       /competitions/{id}/participants [get]
func GetCompetitionParticipants(c *fiber.Ctx) error {
	id := c.Params("id")
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	users, teamsList, err := compRepo.GetCompetitionParticipants(ctx, id)
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Failed to fetch participants"})
	}

	return c.JSON(fiber.Map{
		"registeredUsers": users,
		"registeredTeams": teamsList,
	})
}

// GetCompetitionTeams godoc
// @Summary      List Competition Teams
// @Description  Retrieves teams enrolled in a competition
// @Tags         competitions
// @Produce      json
// @Param        id path string true "Competition ID"
// @Success      200 {object} map[string]interface{} "Teams list"
// @Router       /competitions/{id}/teams [get]
func GetCompetitionTeams(c *fiber.Ctx) error {
	id := c.Params("id")
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	teamsList, err := teamRepo.GetTeams(ctx, id, 100)
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Failed to load teams"})
	}

	return c.JSON(fiber.Map{
		"teams": teamsList,
	})
}

// GetMyCompetitionTeam godoc
// @Summary      Get User's Competition Team
// @Description  Retrieves the team that the user represents in this competition
// @Tags         competitions
// @Security     BearerAuth
// @Produce      json
// @Param        id path string true "Competition ID"
// @Success      200 {object} map[string]interface{} "User's competition team"
// @Router       /competitions/{id}/teams/my [get]
func GetMyCompetitionTeam(c *fiber.Ctx) error {
	id := c.Params("id")
	userID, ok := c.Locals("userId").(string)
	if !ok || userID == "" {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"message": "Authentication required"})
	}

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	team, err := teamRepo.GetMyTeam(ctx, userID, id)
	if err != nil || team == nil {
		return c.JSON(nil)
	}

	return c.JSON(team)
}

