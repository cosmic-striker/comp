package config

import (
	"fmt"
	"log"
	"os"
	"strings"

	"github.com/joho/godotenv"
)

type Config struct {
	Port                 string
	NodeEnv              string
	RedisURL             string
	JWTSecret            string
	JWTRefreshSecret     string
	OTPSecret            string
	CorsOrigin           string
	ApiPublicURL         string
	FrontendURL          string
	OAuthRedirectBaseURL string
	GoogleClientID       string
	GoogleClientSecret   string
	GitHubClientID       string
	GitHubClientSecret   string
	SMTPHost             string
	SMTPPort             string
	SMTPUser             string
	SMTPPass             string
	EmailFrom            string
}

var AppConfig *Config

func LoadConfig() *Config {
	loadEnvFiles()

	port := getEnv("PORT", "5002")
	nodeEnv := getEnv("NODE_ENV", getEnv("ENVIRONMENT", "development"))

	redisURL := getEnv("REDIS_URL", "redis://localhost:6379")
	jwtSecret := getEnv("JWT_SECRET", "")
	jwtRefreshSecret := getEnv("JWT_REFRESH_SECRET", "")
	corsOrigin := getEnv("ALLOWED_ORIGINS", getEnv("CORS_ORIGIN", "http://localhost:3002,http://localhost:3006,http://localhost:3008"))
	apiPublicURL := getEnv("API_PUBLIC_URL", fmt.Sprintf("http://localhost:%s", port))
	frontendURL := getEnv("FRONTEND_URL", "http://localhost:3002")
	oauthRedirectBaseURL := getEnv("OAUTH_REDIRECT_BASE_URL", frontendURL)
	otpSecret := getEnv("OTP_SECRET", "")
	googleClientID := getEnv("GOOGLE_CLIENT_ID", "")
	googleClientSecret := getEnv("GOOGLE_CLIENT_SECRET", "")
	githubClientID := getEnv("GITHUB_CLIENT_ID", "")
	githubClientSecret := getEnv("GITHUB_CLIENT_SECRET", "")
	smtpHost := getEnv("SMTP_HOST", "smtp.gmail.com")
	smtpPort := getEnv("SMTP_PORT", "587")
	smtpUser := getEnv("SMTP_USER", "")
	smtpPass := getEnv("SMTP_PASS", "")
	emailFrom := getEnv("EMAIL_FROM", smtpUser)

	if len(jwtSecret) < 32 {
		panic("JWT_SECRET is not set or too short (must be >= 32 chars). Set it in .env.local (local) or .env.prod (production).")
	}
	if len(jwtRefreshSecret) < 32 {
		panic("JWT_REFRESH_SECRET is not set or too short (must be >= 32 chars). Set it in .env.local (local) or .env.prod (production).")
	}
	if len(otpSecret) < 32 {
		otpSecret = jwtSecret
	}

	AppConfig = &Config{
		Port:                 port,
		NodeEnv:              nodeEnv,
		RedisURL:             redisURL,
		JWTSecret:            jwtSecret,
		JWTRefreshSecret:     jwtRefreshSecret,
		OTPSecret:            otpSecret,
		CorsOrigin:           corsOrigin,
		ApiPublicURL:         apiPublicURL,
		FrontendURL:          frontendURL,
		OAuthRedirectBaseURL: oauthRedirectBaseURL,
		GoogleClientID:       googleClientID,
		GoogleClientSecret:   googleClientSecret,
		GitHubClientID:       githubClientID,
		GitHubClientSecret:   githubClientSecret,
		SMTPHost:             smtpHost,
		SMTPPort:             smtpPort,
		SMTPUser:             smtpUser,
		SMTPPass:             smtpPass,
		EmailFrom:            emailFrom,
	}

	return AppConfig
}

func getEnv(key, defaultVal string) string {
	if val, ok := os.LookupEnv(key); ok && val != "" {
		return val
	}
	return defaultVal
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
