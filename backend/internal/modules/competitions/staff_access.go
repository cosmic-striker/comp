package competitions

import (
	"context"
	"errors"
	"strings"
	"time"

	"github.com/ExoQuest/exoquest-competition-backend-go/internal/database"
	"github.com/ExoQuest/exoquest-competition-backend-go/internal/middleware"
	"github.com/ExoQuest/exoquest-competition-backend-go/internal/models"
	"github.com/gofiber/fiber/v2"
)

func authorizeCompetitionStaff(c *fiber.Ctx, compID string, allowedRoles ...string) (bool, *models.Competition, error) {
	if database.CompPool == nil {
		return false, nil, errors.New("database unavailable")
	}

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	comp, err := findPgCompetition(ctx, compID)
	if err != nil {
		return false, nil, err
	}

	userID, _ := c.Locals("userId").(string)
	username, _ := c.Locals("username").(string)
	role, _ := c.Locals("role").(string)
	if role == "" {
		role, _ = c.Locals("userRole").(string)
	}
	tokenCompID, _ := c.Locals("competitionId").(string)
	var email string
	if claims, ok := c.Locals("user").(*middleware.JWTClaims); ok && claims != nil {
		email = claims.Email
		if role == "" {
			role = claims.Role
		}
		if tokenCompID == "" {
			tokenCompID = claims.CompetitionID
		}
	}

	if strings.EqualFold(role, "admin") || strings.EqualFold(role, "superadmin") {
		return true, comp, nil
	}

	roleAllowed := func(r string) bool {
		if len(allowedRoles) == 0 {
			return true
		}
		for _, ar := range allowedRoles {
			if strings.EqualFold(ar, r) {
				return true
			}
			if strings.EqualFold(ar, "moderator") && strings.EqualFold(r, "event_moderator") {
				return true
			}
		}
		return false
	}

	tokenMatchesComp := tokenCompID == "" || tokenCompID == "*" ||
		strings.EqualFold(tokenCompID, comp.ID) ||
		(comp.Slug != "" && strings.EqualFold(tokenCompID, comp.Slug))
	if !tokenMatchesComp {
		return false, comp, nil
	}

	if strings.EqualFold(role, "organizer") && comp.OrganizerID != "" && userID == comp.OrganizerID {
		return true, comp, nil
	}

	var credRole string
	err = database.CompPool.QueryRow(ctx, `
		SELECT COALESCE(NULLIF(role, ''), 'organizer')
		FROM competition.organizer_credentials
		WHERE competition_id = $1::uuid
		  AND COALESCE(status, 'active') = 'active'
		  AND (
			($2 <> '' AND id::text = $2)
			OR ($3 <> '' AND lower(email) = lower($3))
		  )
		LIMIT 1
	`, comp.ID, userID, email).Scan(&credRole)
	if err == nil && roleAllowed(credRole) {
		return true, comp, nil
	}

	if userID != "" || username != "" || email != "" {
		var staffRole string
		err := database.CompPool.QueryRow(ctx, `
			SELECT role FROM competition.competition_staff
			WHERE competition_id = $1 AND status = 'active'
			  AND (
				($2 <> '' AND (id::text = $2 OR core_user_id::text = $2))
				OR ($3 <> '' AND lower(username::text) = lower($3))
				OR ($4 <> '' AND lower(email::text) = lower($4))
			  )
			LIMIT 1
		`, comp.ID, userID, username, email).Scan(&staffRole)
		if err == nil && roleAllowed(staffRole) {
			return true, comp, nil
		}
	}

	return false, comp, nil
}
