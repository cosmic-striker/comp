package crypto

// Reversible encryption for competition staff passwords, so organizers can
// reveal warden/moderator credentials in the console. Login still uses bcrypt;
// this copy exists only for the audited reveal endpoint.
//
// Key: STAFF_PASSWORD_ENC_KEY = 32 random bytes, base64 encoded
//      (e.g. `openssl rand -base64 32`). Must be identical in the admin
//      backend and the competition backend. Format: "v1:" + base64(nonce|ciphertext).

import (
	"crypto/aes"
	"crypto/cipher"
	"crypto/rand"
	"encoding/base64"
	"errors"
	"os"
	"strings"
)

var ErrStaffKeyMissing = errors.New("STAFF_PASSWORD_ENC_KEY is not configured")

func staffKey() ([]byte, error) {
	raw := strings.TrimSpace(os.Getenv("STAFF_PASSWORD_ENC_KEY"))
	if raw == "" {
		return nil, ErrStaffKeyMissing
	}
	key, err := base64.StdEncoding.DecodeString(raw)
	if err != nil || len(key) != 32 {
		return nil, errors.New("STAFF_PASSWORD_ENC_KEY must be 32 bytes, base64 encoded")
	}
	return key, nil
}

func staffGCM() (cipher.AEAD, error) {
	key, err := staffKey()
	if err != nil {
		return nil, err
	}
	block, err := aes.NewCipher(key)
	if err != nil {
		return nil, err
	}
	return cipher.NewGCM(block)
}

// EncryptStaffPassword returns "" with ErrStaffKeyMissing when no key is set,
// so callers can still create accounts (they just won't be revealable).
func EncryptStaffPassword(plain string) (string, error) {
	gcm, err := staffGCM()
	if err != nil {
		return "", err
	}
	nonce := make([]byte, gcm.NonceSize())
	if _, err := rand.Read(nonce); err != nil {
		return "", err
	}
	return "v1:" + base64.StdEncoding.EncodeToString(gcm.Seal(nonce, nonce, []byte(plain), nil)), nil
}

func DecryptStaffPassword(enc string) (string, error) {
	if !strings.HasPrefix(enc, "v1:") {
		return "", errors.New("unsupported ciphertext version")
	}
	gcm, err := staffGCM()
	if err != nil {
		return "", err
	}
	data, err := base64.StdEncoding.DecodeString(strings.TrimPrefix(enc, "v1:"))
	if err != nil || len(data) < gcm.NonceSize() {
		return "", errors.New("malformed ciphertext")
	}
	plain, err := gcm.Open(nil, data[:gcm.NonceSize()], data[gcm.NonceSize():], nil)
	if err != nil {
		return "", errors.New("could not decrypt (wrong key?)")
	}
	return string(plain), nil
}

// GeneratePassword returns a random password of n characters (unambiguous alphabet).
func GeneratePassword(n int) string {
	const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789!@#%*"
	b := make([]byte, n)
	_, _ = rand.Read(b)
	for i := range b {
		b[i] = alphabet[int(b[i])%len(alphabet)]
	}
	return string(b)
}
