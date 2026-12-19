package notifications

import (
	"context"
	"errors"
	"sort"
	"strconv"
	"sync"
	"time"

	"github.com/ExoQuest/exoquest-competition-backend-go/internal/database"
	"github.com/google/uuid"
	"github.com/redis/go-redis/v9"
)

var ErrNotFound = errors.New("notification not found")

type Notification struct {
	ID        string `json:"id"`
	UserID    string `json:"userId"`
	Type      string `json:"type"`
	Category  string `json:"category"`
	Title     string `json:"title"`
	Message   string `json:"message"`
	Read      bool   `json:"read"`
	CreatedAt string `json:"createdAt"`
}

type ListResult struct {
	Notifications []Notification `json:"notifications"`
	Total         int64          `json:"total"`
	HasMore       bool           `json:"hasMore"`
	Cursor        *string        `json:"cursor"`
}

const maxStoredPerUser = 1000

type Store struct {
	mu  sync.RWMutex
	mem map[string][]Notification
}

var DefaultStore = NewStore()

func NewStore() *Store {
	return &Store{mem: make(map[string][]Notification)}
}

func itemsKey(userID string) string {
	return "competition:notifications:" + userID + ":items"
}

func unreadKey(userID string) string {
	return "competition:notifications:" + userID + ":unread"
}

func itemKey(id string) string {
	return "competition:notifications:item:" + id
}

func (s *Store) Create(ctx context.Context, n Notification) (Notification, error) {
	if n.UserID == "" {
		return Notification{}, errors.New("notification userId is required")
	}
	if n.ID == "" {
		n.ID = uuid.NewString()
	}
	now := time.Now().UTC()
	if n.CreatedAt == "" {
		n.CreatedAt = now.Format(time.RFC3339Nano)
	}
	n.Read = false

	if client := database.RedisClient; client != nil {
		pipe := client.TxPipeline()
		pipe.ZAdd(ctx, itemsKey(n.UserID), redis.Z{
			Score:  float64(now.UnixMicro()),
			Member: n.ID,
		})
		pipe.HSet(ctx, itemKey(n.ID), map[string]interface{}{
			"id":        n.ID,
			"userId":    n.UserID,
			"type":      n.Type,
			"category":  n.Category,
			"title":     n.Title,
			"message":   n.Message,
			"read":      "0",
			"createdAt": n.CreatedAt,
		})
		pipe.SAdd(ctx, unreadKey(n.UserID), n.ID)
		pipe.ZRemRangeByRank(ctx, itemsKey(n.UserID), 0, int64(-maxStoredPerUser-1))
		if _, err := pipe.Exec(ctx); err != nil {
			return Notification{}, err
		}
		return n, nil
	}

	s.mu.Lock()
	defer s.mu.Unlock()
	items := append([]Notification{n}, s.mem[n.UserID]...)
	if len(items) > maxStoredPerUser {
		items = items[:maxStoredPerUser]
	}
	s.mem[n.UserID] = items
	return n, nil
}

func (s *Store) List(ctx context.Context, userID string, limit, offset int) (ListResult, error) {
	if limit <= 0 {
		limit = 20
	}
	if limit > 100 {
		limit = 100
	}
	if offset < 0 {
		offset = 0
	}

	if client := database.RedisClient; client != nil {
		key := itemsKey(userID)
		total, err := client.ZCard(ctx, key).Result()
		if err != nil {
			return ListResult{}, err
		}
		ids, err := client.ZRevRange(ctx, key, int64(offset), int64(offset+limit-1)).Result()
		if err != nil {
			return ListResult{}, err
		}
		items := make([]Notification, 0, len(ids))
		for _, id := range ids {
			values, err := client.HGetAll(ctx, itemKey(id)).Result()
			if err != nil {
				return ListResult{}, err
			}
			if len(values) == 0 {
				continue
			}
			items = append(items, Notification{
				ID:        values["id"],
				UserID:    values["userId"],
				Type:      values["type"],
				Category:  values["category"],
				Title:     values["title"],
				Message:   values["message"],
				Read:      values["read"] == "1",
				CreatedAt: values["createdAt"],
			})
		}
		nextOffset := offset + len(ids)
		result := ListResult{
			Notifications: items,
			Total:         total,
			HasMore:       int64(nextOffset) < total,
		}
		if result.HasMore {
			cursor := strconv.Itoa(nextOffset)
			result.Cursor = &cursor
		}
		return result, nil
	}

	s.mu.RLock()
	all := append([]Notification(nil), s.mem[userID]...)
	s.mu.RUnlock()
	sort.SliceStable(all, func(i, j int) bool {
		left, leftErr := time.Parse(time.RFC3339Nano, all[i].CreatedAt)
		right, rightErr := time.Parse(time.RFC3339Nano, all[j].CreatedAt)
		if leftErr != nil || rightErr != nil {
			return all[i].CreatedAt > all[j].CreatedAt
		}
		return left.After(right)
	})

	total := len(all)
	start := offset
	if start > total {
		start = total
	}
	end := start + limit
	if end > total {
		end = total
	}
	items := append([]Notification(nil), all[start:end]...)
	result := ListResult{
		Notifications: items,
		Total:         int64(total),
		HasMore:       end < total,
	}
	if result.HasMore {
		cursor := strconv.Itoa(end)
		result.Cursor = &cursor
	}
	return result, nil
}

func (s *Store) UnreadCount(ctx context.Context, userID string) (int64, error) {
	if client := database.RedisClient; client != nil {
		return client.SCard(ctx, unreadKey(userID)).Result()
	}

	s.mu.RLock()
	defer s.mu.RUnlock()
	var count int64
	for _, n := range s.mem[userID] {
		if !n.Read {
			count++
		}
	}
	return count, nil
}

func (s *Store) MarkRead(ctx context.Context, userID, id string) error {
	if client := database.RedisClient; client != nil {
		values, err := client.HGetAll(ctx, itemKey(id)).Result()
		if err != nil {
			return err
		}
		if len(values) == 0 || values["userId"] != userID {
			return ErrNotFound
		}
		pipe := client.TxPipeline()
		pipe.HSet(ctx, itemKey(id), "read", "1")
		pipe.SRem(ctx, unreadKey(userID), id)
		_, err = pipe.Exec(ctx)
		return err
	}

	s.mu.Lock()
	defer s.mu.Unlock()
	items, ok := s.mem[userID]
	if !ok {
		return ErrNotFound
	}
	for i := range items {
		if items[i].ID == id {
			items[i].Read = true
			s.mem[userID] = items
			return nil
		}
	}
	return ErrNotFound
}

func (s *Store) MarkAllRead(ctx context.Context, userID string) error {
	if client := database.RedisClient; client != nil {
		ids, err := client.SMembers(ctx, unreadKey(userID)).Result()
		if err != nil {
			return err
		}
		if len(ids) == 0 {
			return nil
		}
		pipe := client.TxPipeline()
		for _, id := range ids {
			pipe.HSet(ctx, itemKey(id), "read", "1")
		}
		pipe.Del(ctx, unreadKey(userID))
		_, err = pipe.Exec(ctx)
		return err
	}

	s.mu.Lock()
	defer s.mu.Unlock()
	items := s.mem[userID]
	for i := range items {
		items[i].Read = true
	}
	if items != nil {
		s.mem[userID] = items
	}
	return nil
}
