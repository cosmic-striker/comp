package crypto

import (
	"encoding/base64"
	"errors"
	"strings"
	"testing"
)

func testStaffKey() string {
	return base64.StdEncoding.EncodeToString([]byte("0123456789abcdef0123456789abcdef"))
}

func TestEncryptStaffPasswordFailsWithoutKey(t *testing.T) {
	t.Setenv("STAFF_PASSWORD_ENC_KEY", "")
	enc, err := EncryptStaffPassword("secret123")
	if !errors.Is(err, ErrStaffKeyMissing) {
		t.Fatalf("expected ErrStaffKeyMissing, got %v", err)
	}
	if enc != "" {
		t.Fatalf("expected empty ciphertext, got %q", enc)
	}
}

func TestEncryptStaffPasswordRejectsWrongKeyLength(t *testing.T) {
	t.Setenv("STAFF_PASSWORD_ENC_KEY", base64.StdEncoding.EncodeToString([]byte("short")))
	if _, err := EncryptStaffPassword("secret123"); err == nil {
		t.Fatal("expected error for wrong key length")
	}
}

func TestEncryptDecryptStaffPasswordRoundTrip(t *testing.T) {
	t.Setenv("STAFF_PASSWORD_ENC_KEY", testStaffKey())
	enc, err := EncryptStaffPassword("secret123")
	if err != nil {
		t.Fatalf("EncryptStaffPassword returned error: %v", err)
	}
	plain, err := DecryptStaffPassword(enc)
	if err != nil {
		t.Fatalf("DecryptStaffPassword returned error: %v", err)
	}
	if plain != "secret123" {
		t.Fatalf("round trip mismatch: got %q", plain)
	}
}

func TestDecryptStaffPasswordRejectsUnsupportedVersion(t *testing.T) {
	t.Setenv("STAFF_PASSWORD_ENC_KEY", testStaffKey())
	if _, err := DecryptStaffPassword("v2:abcdef"); err == nil {
		t.Fatal("expected error for unsupported ciphertext version")
	}
}

func TestDecryptStaffPasswordRejectsTamperedCiphertext(t *testing.T) {
	t.Setenv("STAFF_PASSWORD_ENC_KEY", testStaffKey())
	enc, err := EncryptStaffPassword("secret123")
	if err != nil {
		t.Fatalf("EncryptStaffPassword returned error: %v", err)
	}
	raw, err := base64.StdEncoding.DecodeString(strings.TrimPrefix(enc, "v1:"))
	if err != nil {
		t.Fatalf("failed to decode ciphertext: %v", err)
	}
	raw[len(raw)-1] ^= 0xff
	tampered := "v1:" + base64.StdEncoding.EncodeToString(raw)
	if _, err := DecryptStaffPassword(tampered); err == nil {
		t.Fatal("expected error for tampered ciphertext")
	}
}

func TestGeneratePasswordLength(t *testing.T) {
	if got := GeneratePassword(16); len(got) != 16 {
		t.Fatalf("expected length 16, got %d", len(got))
	}
}

func TestGeneratePasswordUsesAllowedAlphabet(t *testing.T) {
	const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789!@#%*"
	for _, r := range GeneratePassword(64) {
		if !strings.ContainsRune(alphabet, r) {
			t.Fatalf("unexpected character %q in generated password", r)
		}
	}
}
