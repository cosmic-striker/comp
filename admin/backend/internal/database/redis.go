package database

import (
	"context"
	"log"
	"time"

	"github.com/ExoQuest/exoquest-competition-config-backend-go/internal/config"
	"github.com/redis/go-redis/v9"
)

var RedisClient *redis.Client

func ConnectRedis(cfg *config.Config) (*redis.Client, error) {
	opts, err := redis.ParseURL(cfg.RedisURL)
	if err != nil {
		opts = &redis.Options{
			Addr: "localhost:6379",
		}
	}

	client := redis.NewClient(opts)

	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()

	if err := client.Ping(ctx).Err(); err != nil {
		log.Printf("[Redis] Warning: Redis unavailable (%v). Operating with in-memory / direct DB fallbacks.", err)
		client.Close()
		RedisClient = nil
		return nil, err
	}

	log.Println("[Redis] Connected to Redis successfully")
	RedisClient = client
	return RedisClient, nil
}

func InvalidateCache(patterns ...string) {
	if RedisClient == nil {
		return
	}
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()
	for _, pattern := range patterns {
		iter := RedisClient.Scan(ctx, 0, pattern, 0).Iterator()
		for iter.Next(ctx) {
			_ = RedisClient.Del(ctx, iter.Val()).Err()
		}
	}
}

