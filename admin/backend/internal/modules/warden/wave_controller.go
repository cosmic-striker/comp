package warden

import (
	"context"
	"log"
	"time"

	"github.com/ExoQuest/exoquest-competition-config-backend-go/internal/database"
	"github.com/gofiber/fiber/v2"
)

// StartWaveScheduler runs a standing background loop that unlocks scheduled waves
func StartWaveScheduler() {
	ticker := time.NewTicker(30 * time.Second)
	go func() {
		for range ticker.C {
			ProcessDueWaves()
		}
	}()
	log.Println("[Wave-Scheduler] Standing wave release scheduler active (30s interval)")
}

// ProcessDueWaves finds scheduled waves whose release_at has elapsed and unlocks them
func ProcessDueWaves() {
	if database.CompPool == nil {
		return
	}
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	rows, err := database.CompPool.Query(ctx, `
		UPDATE competition.waves
		SET is_published = true, status = 'published', published_at = NOW()
		WHERE is_published = false AND release_at <= NOW()
		RETURNING id::text, competition_id::text, wave_number, COALESCE(name, title)
	`)
	if err != nil {
		return
	}
	defer rows.Close()

	type unlocked struct {
		id, compID, title string
		num               int
	}
	var list []unlocked
	for rows.Next() {
		var u unlocked
		if err := rows.Scan(&u.id, &u.compID, &u.num, &u.title); err == nil {
			list = append(list, u)
		}
	}

	for _, u := range list {
		_, _ = database.CompPool.Exec(ctx, `
			UPDATE competition.challenges
			SET status = 'ACTIVE', updated_at = NOW()
			WHERE id IN (SELECT challenge_id FROM competition.wave_challenges WHERE wave_id = $1)
		`, u.id)
		log.Printf("[Wave-Scheduler] Auto-unlocked Wave %d (%s) for Competition %s", u.num, u.title, u.compID)
	}
}

// ReleaseWaveNow allows an organizer or warden to immediately unlock a wave ahead of schedule
// @Summary      Release Competition Wave Now
// @Tags         warden waves
// @Security     BearerAuth
// @Produce      json
// @Param        id path string true "Competition ID"
// @Param        waveId path string true "Wave ID"
// @Success      200 {object} map[string]interface{} "Success response"
// @Router       /warden/competitions/{id}/waves/{waveId}/release [post]
func ReleaseWaveNow(c *fiber.Ctx) error {
	compID := c.Params("id")
	waveID := c.Params("waveId")

	hasAccess, comp, err := CheckWardenOrStaffAccessWithContext(c, compID, "organizer", "warden")
	if err != nil {
		return c.Status(fiber.StatusNotFound).JSON(fiber.Map{"message": "Competition not found"})
	}
	if !hasAccess {
		return c.Status(fiber.StatusForbidden).JSON(fiber.Map{"message": "Access denied: Staff privileges required"})
	}

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	tag, err := database.CompPool.Exec(ctx, `
		UPDATE competition.waves
		SET is_published = true, status = 'published', published_at = NOW()
		WHERE id::text = $1 AND competition_id = $2
	`, waveID, comp.ID)
	if err != nil || tag.RowsAffected() == 0 {
		return c.Status(fiber.StatusNotFound).JSON(fiber.Map{"message": "Wave not found"})
	}

	_, _ = database.CompPool.Exec(ctx, `
		UPDATE competition.challenges
		SET status = 'ACTIVE', updated_at = NOW()
		WHERE id IN (SELECT challenge_id FROM competition.wave_challenges WHERE wave_id = $1)
	`, waveID)

	return c.JSON(fiber.Map{
		"success": true,
		"message": "Wave released and linked challenges activated!",
	})
}
