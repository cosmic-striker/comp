package main

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestLoadConfigRequiresSecret(t *testing.T) {
	t.Chdir(t.TempDir())
	t.Setenv("ORCH_SECRET", "")
	t.Setenv("ORCH_SECRET_FILE", "")
	if _, err := LoadConfig(); err == nil {
		t.Fatal("expected error when ORCH_SECRET is missing")
	}
}

func TestLoadConfigAppliesDefaults(t *testing.T) {
	t.Chdir(t.TempDir())
	t.Setenv("ORCH_SECRET", strings.Repeat("s", 32))
	for _, k := range []string{"ORCH_ADDR", "ORCH_PORT_RANGE", "ORCH_PRACTICE_PORT_RANGE", "ORCH_ISOLATION", "ORCH_REAPER_SECONDS", "ORCH_MAX_TTL_SECONDS"} {
		t.Setenv(k, "")
	}

	cfg, err := LoadConfig()
	if err != nil {
		t.Fatalf("LoadConfig returned error: %v", err)
	}
	if cfg.Addr != "127.0.0.1:5007" || cfg.PortMin != 20000 || cfg.PortMax != 29999 || cfg.Isolation != "enforce" || cfg.ReaperInterval != 10*time.Second {
		t.Fatalf("unexpected defaults: %+v", cfg)
	}
}

func TestLoadConfigRejectsShortSecret(t *testing.T) {
	t.Chdir(t.TempDir())
	t.Setenv("ORCH_SECRET", "too-short")
	if _, err := LoadConfig(); err == nil {
		t.Fatal("expected error for short ORCH_SECRET")
	}
}

func TestLoadConfigRejectsInvalidPortRange(t *testing.T) {
	t.Chdir(t.TempDir())
	t.Setenv("ORCH_SECRET", strings.Repeat("s", 32))
	t.Setenv("ORCH_PORT_RANGE", "99999-100000")
	if _, err := LoadConfig(); err == nil {
		t.Fatal("expected error for invalid ORCH_PORT_RANGE")
	}
}

func TestLoadConfigRejectsShortPracticeSecret(t *testing.T) {
	t.Chdir(t.TempDir())
	t.Setenv("ORCH_SECRET", strings.Repeat("s", 32))
	t.Setenv("ORCH_PRACTICE_SECRET", "short")
	if _, err := LoadConfig(); err == nil {
		t.Fatal("expected error for short ORCH_PRACTICE_SECRET")
	}
}

func TestEnvIntRejectsNonPositive(t *testing.T) {
	t.Setenv("ORCH_TEST_INT", "0")
	if _, err := envInt("ORCH_TEST_INT", 5); err == nil {
		t.Fatal("expected error for non-positive integer")
	}
}

func TestEnvIntReturnsDefaultWhenEmpty(t *testing.T) {
	t.Setenv("ORCH_TEST_INT", "")
	got, err := envInt("ORCH_TEST_INT", 5)
	if err != nil || got != 5 {
		t.Fatalf("expected 5, got %d (%v)", got, err)
	}
}

func TestReadSecretReadsFileWhenConfigured(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "secret")
	if err := os.WriteFile(path, []byte("  file-secret  \n"), 0o600); err != nil {
		t.Fatalf("failed to write secret file: %v", err)
	}
	t.Setenv("ORCH_TEST_SECRET", "env-secret")
	t.Setenv("ORCH_TEST_SECRET_FILE", path)
	if got := readSecret("ORCH_TEST_SECRET", "ORCH_TEST_SECRET_FILE"); got != "file-secret" {
		t.Fatalf("expected trimmed file secret, got %q", got)
	}
}

func TestLoadDotEnvFilesSetsMissingVarsOnly(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, ".env.test")
	if err := os.WriteFile(path, []byte("EXO_DOTENV_KEEP=fromfile\nEXO_DOTENV_NEW=fromfile\n# comment\n"), 0o600); err != nil {
		t.Fatalf("failed to write dotenv file: %v", err)
	}
	t.Setenv("EXO_DOTENV_KEEP", "fromenv")
	t.Setenv("EXO_DOTENV_NEW", "")
	loadDotEnvFiles(path)
	if os.Getenv("EXO_DOTENV_KEEP") != "fromenv" {
		t.Fatalf("expected existing env var to win, got %q", os.Getenv("EXO_DOTENV_KEEP"))
	}
	if os.Getenv("EXO_DOTENV_NEW") != "fromfile" {
		t.Fatalf("expected missing env var to be filled, got %q", os.Getenv("EXO_DOTENV_NEW"))
	}
}
