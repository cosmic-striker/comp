package middleware

import (
	"strings"

	"github.com/ExoQuest/exoquest-competition-config-backend-go/internal/config"
	"github.com/gofiber/fiber/v2"
	"github.com/gofiber/fiber/v2/middleware/cors"
)

func CorsMiddleware(cfg *config.Config) fiber.Handler {
	return cors.New(cors.Config{
		AllowOriginsFunc: func(origin string) bool {
			return CORSOriginAllowed(origin, cfg.CorsOrigin, cfg.NodeEnv)
		},
		AllowHeaders:     "Origin, Content-Type, Accept, Authorization, X-XSRF-TOKEN, X-CSRF-TOKEN, x-auth-namespace, X-Auth-Namespace, Cache-Control, Pragma, X-Requested-With",
		AllowMethods:     "GET, POST, HEAD, PUT, DELETE, PATCH, OPTIONS",
		AllowCredentials: true,
		ExposeHeaders:    "Content-Length, X-Total-Count",
	})
}

func SecurityHeaders() fiber.Handler {
	return func(c *fiber.Ctx) error {
		c.Set("X-Content-Type-Options", "nosniff")
		c.Set("X-Frame-Options", "DENY")
		c.Set("X-XSS-Protection", "1; mode=block")
		c.Set("Referrer-Policy", "strict-origin-when-cross-origin")

		path := c.Path()
		if strings.HasPrefix(path, "/api/") {
			c.Set("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate")
			c.Set("Pragma", "no-cache")
			c.Set("Expires", "0")
		}

		return c.Next()
	}
}
