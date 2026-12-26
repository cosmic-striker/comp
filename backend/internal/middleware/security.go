package middleware

import (
	"github.com/ExoQuest/exoquest-competition-backend-go/internal/config"
	"github.com/gofiber/fiber/v2"
	"github.com/gofiber/fiber/v2/middleware/cors"
)

func CorsMiddleware(cfg *config.Config) fiber.Handler {
	return cors.New(cors.Config{
		AllowOriginsFunc: func(origin string) bool {
			return CORSOriginAllowed(origin, cfg.CorsOrigin, cfg.NodeEnv)
		},
		AllowCredentials: true,
		AllowMethods:     "GET, POST, HEAD, PUT, DELETE, PATCH, OPTIONS",
		AllowHeaders:     "Origin, Content-Type, Accept, Authorization, X-XSRF-TOKEN, X-CSRF-TOKEN, X-Device-Name, x-auth-namespace, X-Requested-With",
		ExposeHeaders:    "X-CSRF-Token-Value",
	})
}

func SecurityHeaders() fiber.Handler {
	return func(c *fiber.Ctx) error {
		c.Set("X-Content-Type-Options", "nosniff")
		c.Set("X-Frame-Options", "DENY")
		c.Set("X-XSS-Protection", "1; mode=block")
		c.Set("Referrer-Policy", "strict-origin-when-cross-origin")
		return c.Next()
	}
}
