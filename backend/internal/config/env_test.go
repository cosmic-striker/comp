package config

import (
	"strings"
	"testing"
)

func TestGetEnvReturnsFallbackForUnsetOrEmpty(t *testing.T) {
	t.Setenv("EXO_TEST_EMPTY", "")
	if got := getEnv("EXO_TEST_EMPTY", "fallback"); got != "fallback" {
		t.Fatalf("expected fallback, got %q", got)
	}
}

func TestGetEnvReturnsValueWhenSet(t *testing.T) {
	t.Setenv("EXO_TEST_VALUE", "configured")
	if got := getEnv("EXO_TEST_VALUE", "fallback"); got != "configured" {
		t.Fatalf("expected configured value, got %q", got)
	}
}

func TestLoadConfigAppliesDefaults(t *testing.T) {
	t.Chdir(t.TempDir())
	t.Setenv("JWT_SECRET", strings.Repeat("a", 32))
	t.Setenv("JWT_REFRESH_SECRET", strings.Repeat("b", 32))
	t.Setenv("PORT", "")
	t.Setenv("SMTP_HOST", "smtp.gmail.com")

	cfg := LoadConfig()
	if cfg.Port != "5002" || cfg.RedisURL != "redis://localhost:6379" {
		t.Fatalf("unexpected defaults: port=%q redis=%q", cfg.Port, cfg.RedisURL)
	}
}

func TestLoadConfigPanicsOnShortJWTSecret(t *testing.T) {
	t.Chdir(t.TempDir())
	t.Setenv("JWT_SECRET", "too-short")
	t.Setenv("JWT_REFRESH_SECRET", strings.Repeat("b", 32))

	defer func() {
		if r := recover(); r == nil {
			t.Fatal("expected LoadConfig to panic on short JWT_SECRET")
		}
	}()
	LoadConfig()
}

func TestLoadConfigPanicsOnUnsupportedAppEnv(t *testing.T) {
	t.Chdir(t.TempDir())
	t.Setenv("JWT_SECRET", strings.Repeat("a", 32))
	t.Setenv("JWT_REFRESH_SECRET", strings.Repeat("b", 32))
	t.Setenv("APP_ENV", "staging-unknown")

	defer func() {
		if r := recover(); r == nil {
			t.Fatal("expected LoadConfig to panic on unsupported APP_ENV")
		}
	}()
	LoadConfig()
}
