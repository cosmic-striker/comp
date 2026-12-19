package main

import (
	"strings"
	"testing"
)

func testRequest() *CreateRequest {
	return &CreateRequest{
		ID:            "11111111-1111-1111-1111-111111111111",
		Scope:         "competition",
		CompetitionID: "22222222-2222-2222-2222-222222222222",
		OwnerKey:      "owner_1",
		Image:         "nginx:1.25",
		Ports:         []PortSpec{{Container: 80, Protocol: ""}},
	}
}

func testConfig() *Config {
	return &Config{
		Registries:    []string{"docker.io"},
		MaxTTLSeconds: 3600,
	}
}

func TestValidImageAcceptsDockerHubTag(t *testing.T) {
	if err := ValidImage("nginx:1.25", []string{"docker.io"}); err != nil {
		t.Fatalf("expected valid image, got %v", err)
	}
}

func TestValidImageAcceptsAllowListedRegistry(t *testing.T) {
	if err := ValidImage("ghcr.io/owner/app:v1", []string{"docker.io", "ghcr.io"}); err != nil {
		t.Fatalf("expected valid image, got %v", err)
	}
}

func TestValidImageRejectsUnlistedRegistry(t *testing.T) {
	if err := ValidImage("private.example.com/app:v1", []string{"docker.io"}); err == nil {
		t.Fatal("expected unlisted registry to be rejected")
	}
}

func TestValidImageRejectsMissingTagAndDigest(t *testing.T) {
	if err := ValidImage("nginx", []string{"docker.io"}); err == nil {
		t.Fatal("expected image without tag or digest to be rejected")
	}
}

func TestValidImageRejectsLeadingDash(t *testing.T) {
	if err := ValidImage("-nginx:1.25", []string{"docker.io"}); err == nil {
		t.Fatal("expected leading dash to be rejected")
	}
}

func TestValidImageAcceptsPinnedDigest(t *testing.T) {
	ref := "nginx@sha256:" + strings.Repeat("a", 64)
	if err := ValidImage(ref, []string{"docker.io"}); err != nil {
		t.Fatalf("expected digest-pinned image to be valid, got %v", err)
	}
}

func TestValidImageRejectsInvalidDigest(t *testing.T) {
	if err := ValidImage("nginx@sha256:xyz", []string{"docker.io"}); err == nil {
		t.Fatal("expected invalid digest to be rejected")
	}
}

func TestValidImageRejectsUppercaseRepository(t *testing.T) {
	if err := ValidImage("Nginx:1.25", []string{"docker.io"}); err == nil {
		t.Fatal("expected uppercase repository to be rejected")
	}
}

func TestNormalizeFillsDefaults(t *testing.T) {
	req := testRequest()
	if err := req.Normalize(testConfig()); err != nil {
		t.Fatalf("Normalize returned error: %v", err)
	}
	if req.CPU != 0.5 || req.MemoryMB != 256 || req.StorageMB != 64 || req.PidsLimit != 128 || req.TTLSeconds != 1800 {
		t.Fatalf("unexpected defaults: %+v", req)
	}
	if req.Ports[0].Protocol != "tcp" {
		t.Fatalf("expected default tcp protocol, got %q", req.Ports[0].Protocol)
	}
}

func TestNormalizeRejectsInvalidScope(t *testing.T) {
	req := testRequest()
	req.Scope = "other"
	if err := req.Normalize(testConfig()); err == nil {
		t.Fatal("expected invalid scope to be rejected")
	}
}

func TestNormalizeRejectsInvalidUUID(t *testing.T) {
	req := testRequest()
	req.ID = "not-a-uuid"
	if err := req.Normalize(testConfig()); err == nil {
		t.Fatal("expected invalid UUID to be rejected")
	}
}

func TestNormalizeRejectsInvalidOwnerKey(t *testing.T) {
	req := testRequest()
	req.OwnerKey = "bad key!"
	if err := req.Normalize(testConfig()); err == nil {
		t.Fatal("expected invalid ownerKey to be rejected")
	}
}

func TestNormalizeRejectsRequireDigestWithoutDigest(t *testing.T) {
	cfg := testConfig()
	cfg.RequireDigest = true
	if err := testRequest().Normalize(cfg); err == nil {
		t.Fatal("expected unpinned image to be rejected when RequireDigest is set")
	}
}

func TestNormalizeRejectsDuplicatePort(t *testing.T) {
	req := testRequest()
	req.Ports = []PortSpec{{Container: 80, Protocol: "tcp"}, {Container: 80, Protocol: "TCP"}}
	if err := req.Normalize(testConfig()); err == nil {
		t.Fatal("expected duplicate port to be rejected")
	}
}

func TestNormalizeRejectsCPUBelowMinimum(t *testing.T) {
	req := testRequest()
	req.CPU = 0.01
	if err := req.Normalize(testConfig()); err == nil {
		t.Fatal("expected CPU below minimum to be rejected")
	}
}

func TestNormalizeRejectsMemoryAboveMaximum(t *testing.T) {
	req := testRequest()
	req.MemoryMB = 8192
	if err := req.Normalize(testConfig()); err == nil {
		t.Fatal("expected memory above maximum to be rejected")
	}
}

func TestNormalizeRejectsInvalidEnvKey(t *testing.T) {
	req := testRequest()
	req.Env = map[string]string{"lower_case": "value"}
	if err := req.Normalize(testConfig()); err == nil {
		t.Fatal("expected lowercase env key to be rejected")
	}
}

func TestNormalizeRejectsEnvValueWithNewline(t *testing.T) {
	req := testRequest()
	req.Env = map[string]string{"OK_KEY": "line1\nline2"}
	if err := req.Normalize(testConfig()); err == nil {
		t.Fatal("expected env value with newline to be rejected")
	}
}

func TestNormalizeRejectsDisallowedCapability(t *testing.T) {
	req := testRequest()
	req.CapAdd = []string{"SYS_ADMIN"}
	if err := req.Normalize(testConfig()); err == nil {
		t.Fatal("expected disallowed capability to be rejected")
	}
}

func TestNormalizeDeduplicatesAndSortsCapabilities(t *testing.T) {
	req := testRequest()
	req.CapAdd = []string{"setuid", "CHOWN", "SETUID"}
	if err := req.Normalize(testConfig()); err != nil {
		t.Fatalf("Normalize returned error: %v", err)
	}
	got := strings.Join(req.CapAdd, ",")
	if got != "CHOWN,SETUID" {
		t.Fatalf("expected CHOWN,SETUID, got %q", got)
	}
}

func TestReadOnlyDefaultsTrue(t *testing.T) {
	req := testRequest()
	if !req.readOnly() {
		t.Fatal("expected readOnly() to default true")
	}
}

func TestReadOnlyHonorsExplicitFalse(t *testing.T) {
	f := false
	req := testRequest()
	req.ReadOnlyRoot = &f
	if req.readOnly() {
		t.Fatal("expected explicit false to be honored")
	}
}

func TestNormalizeRejectsTTLAboveConfigMaximum(t *testing.T) {
	req := testRequest()
	req.TTLSeconds = 7200
	if err := req.Normalize(testConfig()); err == nil {
		t.Fatal("expected TTL above config maximum to be rejected")
	}
}
