package middleware

import (
	"github.com/ExoQuest/exoquest-competition-config-backend-go/internal/config"
	"github.com/golang-jwt/jwt/v5"
)

func parseForTest(tokenStr string, claims *JWTClaims) (*jwt.Token, error) {
	return jwt.ParseWithClaims(tokenStr, claims, func(t *jwt.Token) (any, error) {
		return []byte(config.AppConfig.JWTSecret), nil
	})
}
