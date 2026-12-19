package middleware

import (
	"github.com/gofiber/fiber/v2"
	"github.com/gofiber/websocket/v2"
)

func WebSocketOriginMiddleware(allowedOrigins, nodeEnv string) fiber.Handler {
	return func(c *fiber.Ctx) error {
		if !websocket.IsWebSocketUpgrade(c) {
			return fiber.ErrUpgradeRequired
		}
		if !OriginAllowed(c.Get("Origin"), allowedOrigins, nodeEnv) {
			return c.Status(fiber.StatusForbidden).JSON(fiber.Map{"message": "Origin not allowed"})
		}
		c.Locals("allowed", true)
		return c.Next()
	}
}
