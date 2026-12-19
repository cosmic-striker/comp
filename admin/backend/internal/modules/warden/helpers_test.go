package warden

import (
	"strings"
	"testing"

	"golang.org/x/crypto/bcrypt"
)

func TestEnsureUUIDKeepsValidUUID(t *testing.T) {
	id := "11111111-1111-1111-1111-111111111111"
	if got := EnsureUUID(id); got != id {
		t.Fatalf("expected %q, got %q", id, got)
	}
}

func TestEnsureUUIDGeneratesValidUUIDForEmpty(t *testing.T) {
	got := EnsureUUID("")
	if len(got) != 36 || strings.Count(got, "-") != 4 {
		t.Fatalf("expected generated UUID, got %q", got)
	}
}

func TestEnsureUUIDIsDeterministicForNonUUID(t *testing.T) {
	first := EnsureUUID("legacy-user")
	second := EnsureUUID("legacy-user")
	if first != second {
		t.Fatalf("expected deterministic UUID, got %q and %q", first, second)
	}
}

func TestPasswordMatchesHashAcceptsExactMatch(t *testing.T) {
	hash, err := bcrypt.GenerateFromPassword([]byte("Secret123"), bcrypt.MinCost)
	if err != nil {
		t.Fatalf("bcrypt failed: %v", err)
	}
	if !passwordMatchesHash(string(hash), "Secret123") {
		t.Fatal("expected exact password to match")
	}
}

func TestPasswordMatchesHashAcceptsLowercaseFallback(t *testing.T) {
	hash, err := bcrypt.GenerateFromPassword([]byte("secret123"), bcrypt.MinCost)
	if err != nil {
		t.Fatalf("bcrypt failed: %v", err)
	}
	if !passwordMatchesHash(string(hash), "Secret123") {
		t.Fatal("expected lowercase fallback to match")
	}
}

func TestPasswordMatchesHashRejectsEmptyHash(t *testing.T) {
	if passwordMatchesHash("", "Secret123") {
		t.Fatal("expected empty hash to be rejected")
	}
}

func TestFormatFileSizeReturnsBytes(t *testing.T) {
	if got := FormatFileSize(512); got != "512 B" {
		t.Fatalf("expected 512 B, got %q", got)
	}
}

func TestFormatFileSizeReturnsGigabytes(t *testing.T) {
	if got := FormatFileSize(1024 * 1024 * 1024); got != "1.00 GB" {
		t.Fatalf("expected 1.00 GB, got %q", got)
	}
}

func TestValidateAttachmentSecurityRejectsEmptyFile(t *testing.T) {
	if _, err := ValidateAttachmentSecurity("file.txt", nil, 1024); err == nil {
		t.Fatal("expected empty file to be rejected")
	}
}

func TestValidateAttachmentSecurityRejectsOversizeFile(t *testing.T) {
	if _, err := ValidateAttachmentSecurity("file.txt", []byte("hello"), 2); err == nil {
		t.Fatal("expected oversize file to be rejected")
	}
}

func TestValidateAttachmentSecurityRejectsBlockedExtension(t *testing.T) {
	if _, err := ValidateAttachmentSecurity("script.sh", []byte("echo hi"), 1024); err == nil {
		t.Fatal("expected .sh file to be rejected")
	}
}

func TestValidateAttachmentSecurityRejectsUnknownExtension(t *testing.T) {
	if _, err := ValidateAttachmentSecurity("file.xyz", []byte("data"), 1024); err == nil {
		t.Fatal("expected unknown extension to be rejected")
	}
}

func TestValidateAttachmentSecurityRejectsZipWithoutMagic(t *testing.T) {
	if _, err := ValidateAttachmentSecurity("archive.zip", []byte("not a zip"), 1024); err == nil {
		t.Fatal("expected invalid zip magic to be rejected")
	}
}

func TestValidateAttachmentSecurityAcceptsZipMagic(t *testing.T) {
	mime, err := ValidateAttachmentSecurity("archive.zip", []byte("PK\x03\x04data"), 1024)
	if err != nil {
		t.Fatalf("expected valid zip to pass, got %v", err)
	}
	if mime != "application/zip" {
		t.Fatalf("expected application/zip, got %q", mime)
	}
}

func TestValidateAttachmentSecurityAcceptsPngMagic(t *testing.T) {
	png := []byte{0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A, 0x00}
	mime, err := ValidateAttachmentSecurity("image.png", png, 1024)
	if err != nil {
		t.Fatalf("expected valid png to pass, got %v", err)
	}
	if mime != "image/png" {
		t.Fatalf("expected image/png, got %q", mime)
	}
}

func TestValidateAttachmentSecurityAcceptsJsonMime(t *testing.T) {
	mime, err := ValidateAttachmentSecurity("config.json", []byte(`{"ok":true}`), 1024)
	if err != nil {
		t.Fatalf("expected valid json to pass, got %v", err)
	}
	if mime != "application/json" {
		t.Fatalf("expected application/json, got %q", mime)
	}
}
