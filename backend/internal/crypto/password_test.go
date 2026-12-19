package crypto

import (
	"strings"
	"testing"
)

func TestHashPasswordProducesBcryptHash(t *testing.T) {
	hash, err := HashPassword("correct horse battery staple")
	if err != nil {
		t.Fatalf("HashPassword returned error: %v", err)
	}
	if !strings.HasPrefix(hash, "$2") {
		t.Fatalf("expected bcrypt hash prefix, got %q", hash)
	}
}

func TestVerifyPasswordAcceptsBcryptHash(t *testing.T) {
	hash, err := HashPassword("S3cret-pass!")
	if err != nil {
		t.Fatalf("HashPassword returned error: %v", err)
	}
	if !VerifyPassword(hash, "S3cret-pass!") {
		t.Fatal("expected correct bcrypt password to verify")
	}
}

func TestVerifyPasswordRejectsWrongBcryptPassword(t *testing.T) {
	hash, err := HashPassword("S3cret-pass!")
	if err != nil {
		t.Fatalf("HashPassword returned error: %v", err)
	}
	if VerifyPassword(hash, "wrong-password") {
		t.Fatal("expected wrong bcrypt password to be rejected")
	}
}

func TestVerifyPasswordRejectsEmptyInputs(t *testing.T) {
	hash, err := HashPassword("S3cret-pass!")
	if err != nil {
		t.Fatalf("HashPassword returned error: %v", err)
	}
	if VerifyPassword(hash, "") {
		t.Fatal("expected empty plaintext to be rejected")
	}
	if VerifyPassword("", "S3cret-pass!") {
		t.Fatal("expected empty stored hash to be rejected")
	}
}

func TestHashArgon2idProducesEncodedFormat(t *testing.T) {
	hash, err := HashArgon2id("argon2-password")
	if err != nil {
		t.Fatalf("HashArgon2id returned error: %v", err)
	}
	if !strings.HasPrefix(hash, "$argon2id$v=19$") {
		t.Fatalf("unexpected argon2id encoding: %q", hash)
	}
}

func TestVerifyPasswordAcceptsArgon2idHash(t *testing.T) {
	hash, err := HashArgon2id("argon2-password")
	if err != nil {
		t.Fatalf("HashArgon2id returned error: %v", err)
	}
	if !VerifyPassword(hash, "argon2-password") {
		t.Fatal("expected correct argon2id password to verify")
	}
}

func TestVerifyPasswordRejectsWrongArgon2idPassword(t *testing.T) {
	hash, err := HashArgon2id("argon2-password")
	if err != nil {
		t.Fatalf("HashArgon2id returned error: %v", err)
	}
	if VerifyPassword(hash, "not-the-password") {
		t.Fatal("expected wrong argon2id password to be rejected")
	}
}

func TestVerifyPasswordRejectsUnsupportedAlgorithm(t *testing.T) {
	if VerifyPassword("sha256:deadbeef", "anything") {
		t.Fatal("expected unsupported algorithm prefix to be rejected")
	}
}

func TestVerifyPasswordRejectsMalformedArgon2id(t *testing.T) {
	if VerifyPassword("$argon2id$v=19$m=1024", "anything") {
		t.Fatal("expected malformed argon2id hash to be rejected")
	}
}
