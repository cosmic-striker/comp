package notifications

import (
	"context"
	"errors"
	"strconv"
	"time"

	"github.com/gofiber/fiber/v2"
)

func authenticatedUserID(c *fiber.Ctx) (string, bool) {
	userID, ok := c.Locals("userId").(string)
	return userID, ok && userID != ""
}

// @Summary      List Notifications
// @Tags         notifications
// @Security     BearerAuth
// @Produce      json
// @Success      200 {object} map[string]interface{} "Success response"
// @Router       /notifications [get]
func ListNotifications(c *fiber.Ctx) error {
	userID, ok := authenticatedUserID(c)
	if !ok {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"message": "Authentication required"})
	}

	limit := c.QueryInt("limit", 20)
	if limit <= 0 || limit > 100 {
		limit = 20
	}
	offset := 0
	if raw := c.Query("cursor"); raw != "" {
		parsed, err := strconv.Atoi(raw)
		if err != nil || parsed < 0 {
			return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "Invalid cursor"})
		}
		offset = parsed
	}

	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()
	result, err := DefaultStore.List(ctx, userID, limit, offset)
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Failed to load notifications"})
	}
	return c.JSON(result)
}

// @Summary      Get Unread Notification Count
// @Tags         notifications
// @Security     BearerAuth
// @Produce      json
// @Success      200 {object} map[string]interface{} "Success response"
// @Router       /notifications/unread-count [get]
func GetUnreadCount(c *fiber.Ctx) error {
	userID, ok := authenticatedUserID(c)
	if !ok {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"message": "Authentication required"})
	}

	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()
	count, err := DefaultStore.UnreadCount(ctx, userID)
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Failed to load unread count"})
	}
	return c.JSON(fiber.Map{"count": count})
}

// @Summary      Mark Notification Read
// @Tags         notifications
// @Security     BearerAuth
// @Produce      json
// @Param        id path string true "Notification ID"
// @Success      200 {object} map[string]interface{} "Success response"
// @Router       /notifications/{id}/read [patch]
func MarkNotificationRead(c *fiber.Ctx) error {
	userID, ok := authenticatedUserID(c)
	if !ok {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"message": "Authentication required"})
	}
	id := c.Params("id")
	if id == "" {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "Notification ID required"})
	}

	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()
	if err := DefaultStore.MarkRead(ctx, userID, id); err != nil {
		if errors.Is(err, ErrNotFound) {
			return c.Status(fiber.StatusNotFound).JSON(fiber.Map{"message": "Notification not found"})
		}
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Failed to mark notification as read"})
	}
	return c.JSON(fiber.Map{"message": "Notification marked as read"})
}

// @Summary      Mark All Notifications Read
// @Tags         notifications
// @Security     BearerAuth
// @Produce      json
// @Success      200 {object} map[string]interface{} "Success response"
// @Router       /notifications/read-all [patch]
func MarkAllNotificationsRead(c *fiber.Ctx) error {
	userID, ok := authenticatedUserID(c)
	if !ok {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"message": "Authentication required"})
	}

	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()
	if err := DefaultStore.MarkAllRead(ctx, userID); err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Failed to mark notifications as read"})
	}
	return c.JSON(fiber.Map{"message": "All notifications marked as read"})
}
