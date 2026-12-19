package notifications

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/ExoQuest/exoquest-competition-backend-go/internal/database"
)

func TestStoreMemoryPaginationAndRead(t *testing.T) {
	previous := database.RedisClient
	database.RedisClient = nil
	t.Cleanup(func() { database.RedisClient = previous })

	store := NewStore()
	ctx := context.Background()
	for i := 0; i < 3; i++ {
		n, err := store.Create(ctx, Notification{
			UserID:   "user-a",
			Type:     "team-join",
			Category: "team",
			Title:    "New teammate joined",
			Message:  "member joined",
		})
		if err != nil {
			t.Fatalf("create %d: %v", i, err)
		}
		if n.ID == "" || n.CreatedAt == "" {
			t.Fatalf("expected id and createdAt")
		}
		time.Sleep(time.Millisecond)
	}

	first, err := store.List(ctx, "user-a", 2, 0)
	if err != nil {
		t.Fatalf("list first page: %v", err)
	}
	if first.Total != 3 || len(first.Notifications) != 2 || !first.HasMore || first.Cursor == nil {
		t.Fatalf("unexpected first page: %+v", first)
	}

	second, err := store.List(ctx, "user-a", 2, 2)
	if err != nil {
		t.Fatalf("list second page: %v", err)
	}
	if len(second.Notifications) != 1 || second.HasMore || second.Cursor != nil {
		t.Fatalf("unexpected second page: %+v", second)
	}

	count, err := store.UnreadCount(ctx, "user-a")
	if err != nil || count != 3 {
		t.Fatalf("expected unread 3, got %d err=%v", count, err)
	}

	if err := store.MarkRead(ctx, "user-b", first.Notifications[0].ID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("expected not found for other user, got %v", err)
	}
	if err := store.MarkRead(ctx, "user-a", first.Notifications[0].ID); err != nil {
		t.Fatalf("mark read: %v", err)
	}
	count, err = store.UnreadCount(ctx, "user-a")
	if err != nil || count != 2 {
		t.Fatalf("expected unread 2, got %d err=%v", count, err)
	}

	if err := store.MarkAllRead(ctx, "user-a"); err != nil {
		t.Fatalf("mark all read: %v", err)
	}
	count, err = store.UnreadCount(ctx, "user-a")
	if err != nil || count != 0 {
		t.Fatalf("expected unread 0, got %d err=%v", count, err)
	}

	other, err := store.List(ctx, "user-b", 20, 0)
	if err != nil || other.Total != 0 || len(other.Notifications) != 0 {
		t.Fatalf("expected isolated user data, got %+v err=%v", other, err)
	}
}

func TestStoreMemoryTrimsOldest(t *testing.T) {
	previous := database.RedisClient
	database.RedisClient = nil
	t.Cleanup(func() { database.RedisClient = previous })

	store := NewStore()
	ctx := context.Background()
	for i := 0; i < maxStoredPerUser+2; i++ {
		if _, err := store.Create(ctx, Notification{
			UserID:   "user-trim",
			Type:     "custom",
			Category: "update",
			Title:    "notice",
			Message:  "message",
		}); err != nil {
			t.Fatalf("create %d: %v", i, err)
		}
	}
	result, err := store.List(ctx, "user-trim", 100, 0)
	if err != nil {
		t.Fatalf("list: %v", err)
	}
	if result.Total != maxStoredPerUser {
		t.Fatalf("expected %d stored, got %d", maxStoredPerUser, result.Total)
	}
}
