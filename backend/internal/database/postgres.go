package database

import (
	"context"
	"fmt"
	"log"
	"os"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// CompPool connects to the dedicated Competition Database (PostgreSQL port 5433 / docker)
var CompPool *pgxpool.Pool

// ConnectPostgres initializes PostgreSQL pool solely for the Competition database
func ConnectPostgres() error {
	compURL := os.Getenv("COMPETITION_DATABASE_URL")
	if compURL == "" {
		compURL = os.Getenv("DATABASE_URL")
	}
	if compURL == "" {
		return fmt.Errorf("COMPETITION_DATABASE_URL (or DATABASE_URL) is not set; refusing to start without an explicit competition database URL")
	}

	compConfig, err := pgxpool.ParseConfig(compURL)
	if err != nil {
		return fmt.Errorf("failed to parse competition db url: %w", err)
	}
	compConfig.ConnConfig.DefaultQueryExecMode = pgx.QueryExecModeSimpleProtocol
	if compConfig.ConnConfig.RuntimeParams == nil {
		compConfig.ConnConfig.RuntimeParams = make(map[string]string)
	}
	compConfig.ConnConfig.RuntimeParams["search_path"] = "competition, public"
	compConfig.MaxConns = 25
	compConfig.MinConns = 2
	compConfig.MaxConnLifetime = 30 * time.Minute
	compConfig.MaxConnIdleTime = 5 * time.Minute

	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	pool, err := pgxpool.NewWithConfig(ctx, compConfig)
	if err != nil {
		return fmt.Errorf("failed to initialize competition pool: %w", err)
	}
	if err := pool.Ping(ctx); err != nil {
		pool.Close()
		return fmt.Errorf("failed to ping competition database: %w", err)
	}
	CompPool = pool
	log.Printf("[PostgreSQL] Connected to Competition Database successfully (%s)", compConfig.ConnConfig.Host)

	return nil
}

// ClosePostgres closes the connection pool gracefully
func ClosePostgres() {
	if CompPool != nil {
		CompPool.Close()
		log.Println("[PostgreSQL] Competition Database connection pool closed.")
	}
}
