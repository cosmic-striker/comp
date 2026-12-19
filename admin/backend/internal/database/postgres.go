package database

import (
	"context"
	"fmt"
	"log"
	"time"

	"github.com/ExoQuest/exoquest-competition-config-backend-go/internal/config"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

var CompPool *pgxpool.Pool

// ConnectPostgres initializes a connection pool to the dedicated competition PostgreSQL database
func ConnectPostgres(cfg *config.Config) (*pgxpool.Pool, error) {
	dbURL := cfg.DatabaseURL
	if dbURL == "" {
		return nil, fmt.Errorf("COMPETITION_DATABASE_URL (or DATABASE_URL) is not set; refusing to start without an explicit competition database URL")
	}

	poolConfig, err := pgxpool.ParseConfig(dbURL)
	if err != nil {
		return nil, fmt.Errorf("failed to parse postgres database url: %w", err)
	}

	poolConfig.ConnConfig.DefaultQueryExecMode = pgx.QueryExecModeSimpleProtocol
	if poolConfig.ConnConfig.RuntimeParams == nil {
		poolConfig.ConnConfig.RuntimeParams = make(map[string]string)
	}
	poolConfig.ConnConfig.RuntimeParams["search_path"] = "competition, public"
	poolConfig.MaxConns = 25
	poolConfig.MinConns = 2
	poolConfig.MaxConnLifetime = 30 * time.Minute
	poolConfig.MaxConnIdleTime = 5 * time.Minute

	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	pool, err := pgxpool.NewWithConfig(ctx, poolConfig)
	if err != nil {
		return nil, fmt.Errorf("failed to initialize postgres connection pool: %w", err)
	}

	if err := pool.Ping(ctx); err != nil {
		pool.Close()
		return nil, fmt.Errorf("failed to ping postgres database: %w", err)
	}

	CompPool = pool
	log.Printf("[PostgreSQL] Connected to Competition Database successfully on port %d (host: %s, schema: competition)", poolConfig.ConnConfig.Port, poolConfig.ConnConfig.Host)

	return CompPool, nil
}

// ClosePostgres gracefully closes the connection pool
func ClosePostgres() {
	if CompPool != nil {
		CompPool.Close()
		log.Println("[PostgreSQL] Competition Database connection pool closed.")
	}
}

// LogActivity logs activity asynchronously
func LogActivity(userID, username, userRole, category, action, status, ip, userAgent string, details any) {
	log.Printf("[ACTIVITY] user=%s (%s, %s) action=%s category=%s status=%s ip=%s details=%v", username, userID, userRole, action, category, status, ip, details)
}
