package warden

import (
	"encoding/json"
	"net/http/httptest"
	"os"
	"strings"
	"testing"

	"github.com/gofiber/fiber/v2"
)

func TestSanitizeSlug(t *testing.T) {
	tests := []struct {
		input string
		want  string
	}{
		{"OneCTF 2026!", "onectf-2026"},
		{"  My--Cool   CTF  ", "my-cool-ctf"},
		{"!!!", "item"},
		{"web-101", "web-101"},
	}

	for _, tc := range tests {
		if got := sanitizeSlug(tc.input); got != tc.want {
			t.Errorf("sanitizeSlug(%q) = %q, want %q", tc.input, got, tc.want)
		}
	}
}

func TestMemoryHelpers(t *testing.T) {
	if got := parseMemoryToBytes(""); got != 512*1024*1024 {
		t.Fatalf("parseMemoryToBytes(\"\") = %d, want %d", got, 512*1024*1024)
	}
	if got := parseMemoryToBytes("256m"); got != 256*1024*1024 {
		t.Fatalf("parseMemoryToBytes(\"256m\") = %d, want %d", got, 256*1024*1024)
	}
	if got := parseMemoryToBytes("2g"); got != 2*1024*1024*1024 {
		t.Fatalf("parseMemoryToBytes(\"2g\") = %d, want %d", got, 2*1024*1024*1024)
	}

	if got := formatBytesToMemory(256 * 1024 * 1024); got != "256m" {
		t.Fatalf("formatBytesToMemory(256MiB) = %q, want \"256m\"", got)
	}
	if got := formatBytesToMemory(2 * 1024 * 1024 * 1024); got != "2g" {
		t.Fatalf("formatBytesToMemory(2GiB) = %q, want \"2g\"", got)
	}
}

func TestNormalizeDifficulty(t *testing.T) {
	cases := map[string]string{
		"easy":   "EASY",
		"Hard":   "HARD",
		"INSANE": "INSANE",
		"other":  "MEDIUM",
		"":       "MEDIUM",
	}
	for in, want := range cases {
		if got := normalizeDifficulty(in); got != want {
			t.Errorf("normalizeDifficulty(%q) = %q, want %q", in, got, want)
		}
	}
}

func TestEncryptStaffSecret(t *testing.T) {
	orig := os.Getenv("STAFF_PASSWORD_ENC_KEY")
	defer os.Setenv("STAFF_PASSWORD_ENC_KEY", orig)

	_ = os.Setenv("STAFF_PASSWORD_ENC_KEY", "")
	if got := encryptStaffSecret("secret123"); got != "" {
		t.Fatalf("expected empty ciphertext when key is unset, got %q", got)
	}

	_ = os.Setenv("STAFF_PASSWORD_ENC_KEY", "test-key-material")
	ct := encryptStaffSecret("secret123")
	if !strings.HasPrefix(ct, "v1:") || len(ct) <= 10 {
		t.Fatalf("expected v1: prefixed ciphertext, got %q", ct)
	}
}

func TestSubdomainCheckValidation(t *testing.T) {
	app := fiber.New()
	app.Get("/subdomain-check/:slug", SubdomainCheck)

	// Invalid slug (leading hyphen)
	req := httptest.NewRequest("GET", "/subdomain-check/-bad", nil)
	resp, err := app.Test(req)
	if err != nil {
		t.Fatalf("app.Test failed: %v", err)
	}
	if resp.StatusCode != fiber.StatusBadRequest {
		t.Fatalf("expected 400 for invalid slug, got %d", resp.StatusCode)
	}

	// Reserved subdomain
	req2 := httptest.NewRequest("GET", "/subdomain-check/admin", nil)
	resp2, err := app.Test(req2)
	if err != nil {
		t.Fatalf("app.Test failed: %v", err)
	}
	if resp2.StatusCode != fiber.StatusBadRequest {
		t.Fatalf("expected 400 for reserved slug, got %d", resp2.StatusCode)
	}

	// Valid non-reserved slug (with CompPool nil -> available: true)
	req3 := httptest.NewRequest("GET", "/subdomain-check/onectf26", nil)
	resp3, err := app.Test(req3)
	if err != nil {
		t.Fatalf("app.Test failed: %v", err)
	}
	if resp3.StatusCode != fiber.StatusOK {
		t.Fatalf("expected 200 for valid slug, got %d", resp3.StatusCode)
	}
	var payload map[string]any
	if err := json.NewDecoder(resp3.Body).Decode(&payload); err != nil {
		t.Fatalf("failed to decode response: %v", err)
	}
	if avail, _ := payload["available"].(bool); !avail {
		t.Fatalf("expected available=true, got %#v", payload)
	}
}
