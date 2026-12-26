package auth

import (
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"encoding/binary"
	"encoding/hex"
	"fmt"
	"strings"
	"time"
)

const (
	OTPTTL               = 5 * time.Minute
	OTPAttemptWindow     = time.Minute
	OTPMaxFailedAttempts = 5
	OTPCooldown          = 5 * time.Minute
	AccessTokenTTL       = 15 * time.Minute
	RefreshTokenTTL      = 30 * 24 * time.Hour
	OAuthStateTTL        = 10 * time.Minute
	OAuthTicketTTL       = 10 * time.Minute
	DeviceCookieTTL      = 365 * 24 * time.Hour
	defaultOTPCodeLength = 6
	otpModulo            = 1000000
)

func otpSecret() string {
	if configSecret := currentOTPSecret(); configSecret != "" {
		return configSecret
	}
	return "exoquest-dev-otp-secret-fallback-change-me"
}

func GenerateOTPSalt() (string, error) {
	buf := make([]byte, 18)
	if _, err := rand.Read(buf); err != nil {
		return "", err
	}
	return hex.EncodeToString(buf), nil
}

func deriveOTPCode(secret, salt string) string {
	mac := hmac.New(sha256.New, []byte(secret))
	_, _ = mac.Write([]byte(salt))
	sum := mac.Sum(nil)
	n := binary.BigEndian.Uint32(sum[:4]) % otpModulo
	return fmt.Sprintf("%0*d", defaultOTPCodeLength, n)
}

func deriveOTPHash(secret, salt, code string) string {
	mac := hmac.New(sha256.New, []byte(secret))
	_, _ = mac.Write([]byte(salt))
	_, _ = mac.Write([]byte(":"))
	_, _ = mac.Write([]byte(code))
	return hex.EncodeToString(mac.Sum(nil))
}

func NewOTP(secret string) (salt, code, codeHash string, err error) {
	salt, err = GenerateOTPSalt()
	if err != nil {
		return "", "", "", err
	}
	code = deriveOTPCode(secret, salt)
	return salt, code, deriveOTPHash(secret, salt, code), nil
}

func CodeForOTPSalt(secret, salt string) string {
	return deriveOTPCode(secret, salt)
}

func OTPMatches(secret, salt, expectedHash, submitted string) bool {
	submitted = strings.TrimSpace(submitted)
	if len(submitted) != defaultOTPCodeLength {
		return false
	}
	for _, r := range submitted {
		if r < '0' || r > '9' {
			return false
		}
	}
	actual := deriveOTPHash(secret, salt, submitted)
	return subtle.ConstantTimeCompare([]byte(actual), []byte(expectedHash)) == 1
}

func HashRefreshToken(token string) string {
	sum := sha256.Sum256([]byte(token))
	return hex.EncodeToString(sum[:])
}

func GenerateOpaqueToken(byteLen int) (string, error) {
	buf := make([]byte, byteLen)
	if _, err := rand.Read(buf); err != nil {
		return "", err
	}
	return base64.RawURLEncoding.EncodeToString(buf), nil
}

func GenerateStateNonce(provider string) (string, error) {
	nonce, err := GenerateOpaqueToken(32)
	if err != nil {
		return "", err
	}
	return provider + "." + nonce, nil
}
