package warden

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"os"
	"strconv"
	"time"

	"github.com/ExoQuest/exoquest-competition-config-backend-go/internal/config"
)

func signAdminHostToken(compID string) (string, error) {
	var secret []byte
	if config.AppConfig != nil && len(config.AppConfig.JWTSecret) >= 32 {
		secret = []byte(config.AppConfig.JWTSecret)
	} else {
		secret = []byte(os.Getenv("JWT_SECRET"))
	}
	if len(secret) < 32 {
		return "", errors.New("host token signing secret unavailable")
	}
	payload := compID + "|" + strconv.FormatInt(time.Now().Add(30*24*time.Hour).Unix(), 10)
	mac := hmac.New(sha256.New, secret)
	mac.Write([]byte(payload))
	return base64.RawURLEncoding.EncodeToString([]byte(payload)) + "." + base64.RawURLEncoding.EncodeToString(mac.Sum(nil)), nil
}
