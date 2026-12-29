package middleware

import (
	"context"
	"errors"
	"strings"
	"time"

	"github.com/ExoQuest/exoquest-competition-config-backend-go/internal/database"
	"github.com/gofiber/fiber/v2"
	"github.com/jackc/pgx/v5"
)

// RequireApprovedCompetition fails closed unless the authenticated token is
// scoped to a competition whose approval_status is approved and the referenced
// account is still active for that same competition.
func RequireApprovedCompetition(c *fiber.Ctx) error {
	role, _ := c.Locals("role").(string)
	competitionRef, _ := c.Locals("competitionId").(string)
	userID, _ := c.Locals("userId").(string)

	if (role == "admin" || role == "superadmin") && strings.TrimSpace(competitionRef) == "" {
		return c.Next()
	}
	if strings.TrimSpace(userID) == "" || strings.TrimSpace(competitionRef) == "" {
		return c.Status(fiber.StatusForbidden).JSON(fiber.Map{"message": "Approved competition access required"})
	}
	if database.CompPool == nil {
		return c.Status(fiber.StatusServiceUnavailable).JSON(fiber.Map{"message": "Database unavailable"})
	}

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	var approvedID string
	err := database.CompPool.QueryRow(ctx, `
		SELECT c.id::text
		FROM competition.competitions c
		WHERE (c.id::text = $1 OR lower(c.slug) = lower($1))
		  AND c.status <> 'trashed'
		  AND COALESCE(c.approval_status, 'approved') = 'approved'
		  AND (
		      EXISTS (
		          SELECT 1 FROM competition.organizer_credentials oc
		          WHERE oc.competition_id = c.id
		            AND COALESCE(oc.status, 'active') = 'active'
		            AND (oc.id::text = $2 OR lower(oc.username) = lower($2) OR lower(oc.email) = lower($2))
		      )
		      OR EXISTS (
		          SELECT 1 FROM competition.competition_staff cs
		          WHERE cs.competition_id = c.id
		            AND COALESCE(cs.status, 'active') = 'active'
		            AND (cs.id::text = $2 OR lower(COALESCE(cs.username::text, '')) = lower($2) OR lower(COALESCE(cs.email::text, '')) = lower($2))
		      )
		  )
		LIMIT 1
	`, strings.TrimSpace(competitionRef), strings.TrimSpace(userID)).Scan(&approvedID)
	if errors.Is(err, pgx.ErrNoRows) {
		return c.Status(fiber.StatusForbidden).JSON(fiber.Map{"message": "Competition is not approved or access has been revoked"})
	}
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Failed to verify competition approval"})
	}
	c.Locals("approvedCompetitionId", approvedID)
	return c.Next()
}
