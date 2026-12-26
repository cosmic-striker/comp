package competitions

import (
	"context"
	"errors"
	"log"
	"time"

	"github.com/ExoQuest/exoquest-competition-backend-go/internal/database"
	"github.com/gofiber/fiber/v2"
	"github.com/jackc/pgx/v5"
)

// defaultHomepageCMS mirrors the Config service default until an administrator saves content.
func defaultHomepageCMS() fiber.Map {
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

// GetHomepageCMS serves the public competitions-homepage content (written by admins via the Config service).
// GET /api/competitions-cms/homepage  (public, read-only)
// @Summary      Get Competitions Homepage CMS
// @Tags         content
// @Produce      json
// @Success      200 {object} map[string]interface{} "Success response"
// @Router       /competitions-cms/homepage [get]
func GetHomepageCMS(c *fiber.Ctx) error {
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	var raw []byte
	err := database.CompPool.QueryRow(ctx, `SELECT content FROM competition.site_content WHERE key = 'homepage'`).Scan(&raw)
	if errors.Is(err, pgx.ErrNoRows) {
		return c.JSON(defaultHomepageCMS())
	}
	if err != nil {
		log.Printf("[CMS] load failed: %v", err)
		return c.JSON(defaultHomepageCMS())
	}
	c.Set("Content-Type", "application/json")
	return c.Send(raw)
}
