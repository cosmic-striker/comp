package config

import (
	"strings"
	"testing"
)

func TestGetEnvReturnsFallbackWhenEmpty(t *testing.T) {
	t.Setenv("EXO_ADMIN_TEST_EMPTY", "")
	if got := getEnv("EXO_ADMIN_TEST_EMPTY", "fallback"); got != "fallback" {
		t.Fatalf("expected fallback, got %q", got)
	}
}

func TestLoadConfigAppliesDefaults(t *testing.T) {
	t.Chdir(t.TempDir())
	t.Setenv("JWT_SECRET", strings.Repeat("a", 32))
	t.Setenv("PORT", "")

	cfg := LoadConfig()
	if cfg.Port != "5006" || cfg.EmailFrom != "competitions@exoquest.io" {
		t.Fatalf("unexpected defaults: port=%q from=%q", cfg.Port, cfg.EmailFrom)
	}
}

func TestLoadConfigPanicsOnShortJWTSecret(t *testing.T) {
	t.Chdir(t.TempDir())
	t.Setenv("JWT_SECRET", "short")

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
	t.Setenv("APP_ENV", "unknown-env")

	defer func() {
		if r := recover(); r == nil {
			t.Fatal("expected LoadConfig to panic on unsupported APP_ENV")
		}
	}()
	LoadConfig()
}
