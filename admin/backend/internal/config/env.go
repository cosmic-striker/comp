package config

import (
	"fmt"
	"log"
	"os"
	"strings"

	"github.com/joho/godotenv"
)

type Config struct {
	Port             string
	NodeEnv          string
	DatabaseURL      string
	RedisURL         string
	JWTSecret        string
	JWTRefreshSecret string
	CorsOrigin       string
	ApiPublicURL     string
	FrontendURL      string
	SMTPHost         string
	SMTPPort         string
	SMTPUser         string
	SMTPPass         string
	EmailFrom        string

	// First-start platform administrator bootstrap (used only when
	// competition.platform_admins is empty).
	BootstrapAdminUsername string
	BootstrapAdminEmail    string
	BootstrapAdminPassword string
}

var AppConfig *Config

func LoadConfig() *Config {
	loadEnvFiles()

	port := getEnv("PORT", "5006")
	nodeEnv := getEnv("NODE_ENV", getEnv("ENVIRONMENT", "development"))

	dbURL := getEnv("COMPETITION_DATABASE_URL", getEnv("DATABASE_URL", ""))

	cfg := &Config{
		Port:                   port,
		NodeEnv:                nodeEnv,
		DatabaseURL:            dbURL,
		RedisURL:               getEnv("REDIS_URL", "redis://localhost:6379"),
		JWTSecret:              getEnv("JWT_SECRET", ""),
		JWTRefreshSecret:       getEnv("JWT_REFRESH_SECRET", ""),
		CorsOrigin:             getEnv("ALLOWED_ORIGINS", "http://localhost:3006,http://localhost:3008"),
		ApiPublicURL:           getEnv("API_PUBLIC_URL", fmt.Sprintf("http://localhost:%s", port)),
		FrontendURL:            getEnv("FRONTEND_URL", "http://localhost:3006"),
		SMTPHost:               getEnv("SMTP_HOST", ""),
		SMTPPort:               getEnv("SMTP_PORT", "587"),
		SMTPUser:               getEnv("SMTP_USER", ""),
		SMTPPass:               getEnv("SMTP_PASS", ""),
		EmailFrom:              getEnv("FROM_EMAIL", "competitions@exoquest.io"),
		BootstrapAdminUsername: strings.TrimSpace(getEnv("BOOTSTRAP_ADMIN_USERNAME", "")),
		BootstrapAdminEmail:    strings.TrimSpace(getEnv("BOOTSTRAP_ADMIN_EMAIL", "")),
		BootstrapAdminPassword: getEnv("BOOTSTRAP_ADMIN_PASSWORD", ""),
	}

	// Fail closed: no hardcoded fallback secret. JWT_REFRESH_SECRET is not used by this service.
	if len(cfg.JWTSecret) < 32 {
		panic("JWT_SECRET is not set or too short (must be >= 32 chars). Set it in the environment.")
	}

	AppConfig = cfg
	return cfg
}

func getEnv(key, fallback string) string {
	if val := os.Getenv(key); val != "" {
		return val
	}
	return fallback
}

// loadEnvFiles picks the env file from the REAL process environment (never from a file):
//
//	APP_ENV=production (or NODE_ENV=production) -> .env.prod
//	APP_ENV unset / local                       -> .env.local
//
// A missing file is not fatal (containers inject variables directly). Existing process
// variables always win: godotenv.Load never overrides them.
func loadEnvFiles() {
	appEnv := strings.ToLower(strings.TrimSpace(os.Getenv("APP_ENV")))
	if appEnv == "" && strings.EqualFold(strings.TrimSpace(os.Getenv("NODE_ENV")), "production") {
		appEnv = "production"
	}
	var file string
	switch appEnv {
	case "production", "prod":
		file = ".env.prod"
	case "", "local", "development", "dev":
		file = ".env.local"
	default:
		panic(fmt.Sprintf("APP_ENV=%q is not supported; use 'production' or 'local'", appEnv))
	}
	if err := godotenv.Load(file); err != nil {
		log.Printf("[Config] %s not loaded (%v); using process environment only", file, err)
		return
	}
	log.Printf("[Config] Loaded %s", file)
}
