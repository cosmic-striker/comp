package auth

import (
	"context"
	"crypto/subtle"
	"fmt"
	"math"
	"strings"
	"sync"
	"time"

	"github.com/ExoQuest/exoquest-competition-backend-go/internal/config"
	"github.com/ExoQuest/exoquest-competition-backend-go/internal/database"
	"github.com/ExoQuest/exoquest-competition-backend-go/internal/middleware"
	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"
)

type Handler struct {
	Repo                 *Repository
	OTPSecret            string
	Now                  func() time.Time
	SendOTP              func(to, username, code string) error
	OAuthProviders       map[string]OAuthProvider
	RateLimiter          *RateLimiter
	CorsOrigin           string
	NodeEnv              string
	OAuthRedirectBaseURL string
	ForceSecureCookies   bool
}

func currentOTPSecret() string {
	if config.AppConfig != nil {
		if strings.TrimSpace(config.AppConfig.OTPSecret) != "" {
			return config.AppConfig.OTPSecret
		}
		if strings.TrimSpace(config.AppConfig.JWTSecret) != "" {
			return config.AppConfig.JWTSecret
		}
	}
	return "exoquest-dev-otp-secret-fallback-change-me"
}

func (h *Handler) otpSecret() string {
	if strings.TrimSpace(h.OTPSecret) != "" {
		return h.OTPSecret
	}
	return currentOTPSecret()
}

func (h *Handler) now() time.Time {
	if h.Now != nil {
		return h.Now().UTC()
	}
	return time.Now().UTC()
}

func (h *Handler) secureCookies() bool {
	if h.ForceSecureCookies {
		return true
	}
	if config.AppConfig == nil {
		return false
	}
	if strings.EqualFold(strings.TrimSpace(config.AppConfig.NodeEnv), "production") {
		return true
	}
	return strings.HasPrefix(strings.ToLower(config.AppConfig.ApiPublicURL), "https://") ||
		strings.HasPrefix(strings.ToLower(config.AppConfig.FrontendURL), "https://")
}

func (h *Handler) originPolicy() (string, string) {
	cors := h.CorsOrigin
	env := h.NodeEnv
	if config.AppConfig != nil {
		if cors == "" {
			cors = config.AppConfig.CorsOrigin
		}
		if env == "" {
			env = config.AppConfig.NodeEnv
		}
	}
	return cors, env
}

func (h *Handler) OriginGuard(c *fiber.Ctx) error {
	switch c.Method() {
	case fiber.MethodGet, fiber.MethodHead, fiber.MethodOptions:
		return c.Next()
	}
	origin := strings.TrimSpace(c.Get("Origin"))
	if origin == "" {
		return c.Next()
	}
	cors, env := h.originPolicy()
	if !middleware.OriginAllowed(origin, cors, env) {
		return c.Status(fiber.StatusForbidden).JSON(fiber.Map{"message": "Request origin is not allowed"})
	}
	return c.Next()
}

func (h *Handler) CSRFProtect(c *fiber.Ctx) error {
	cookie := strings.TrimSpace(c.Cookies(middleware.CSRFCookieName))
	header := strings.TrimSpace(c.Get("X-XSRF-TOKEN"))
	if header == "" {
		header = strings.TrimSpace(c.Get("X-CSRF-TOKEN"))
	}
	if cookie == "" || header == "" || subtle.ConstantTimeCompare([]byte(cookie), []byte(header)) != 1 {
		return c.Status(fiber.StatusForbidden).JSON(fiber.Map{"message": "Invalid CSRF token"})
	}
	return c.Next()
}

type rateEntry struct {
	Count   int
	ResetAt time.Time
}

type RateLimiter struct {
	mu      sync.Mutex
	entries map[string]rateEntry
}

func NewRateLimiter() *RateLimiter {
	return &RateLimiter{entries: make(map[string]rateEntry)}
}

func (rl *RateLimiter) Allow(ctx context.Context, action, ip string, limit int, window time.Duration) (bool, time.Duration) {
	if limit <= 0 || window <= 0 {
		return true, 0
	}
	if database.RedisClient != nil {
		redisCtx, cancel := context.WithTimeout(ctx, time.Second)
		defer cancel()
		key := fmt.Sprintf("exq:auth:ratelimit:%s:%s", action, ip)
		count, err := database.RedisClient.Incr(redisCtx, key).Result()
		if err == nil {
			if count == 1 {
				_ = database.RedisClient.Expire(redisCtx, key, window).Err()
			}
			if count > int64(limit) {
				ttl, ttlErr := database.RedisClient.TTL(redisCtx, key).Result()
				if ttlErr != nil || ttl < 0 {
					ttl = window
				}
				return false, ttl
			}
			return true, 0
		}
	}

	now := time.Now()
	key := action + ":" + ip
	rl.mu.Lock()
	defer rl.mu.Unlock()
	if len(rl.entries) > 10000 {
		for k, entry := range rl.entries {
			if !now.Before(entry.ResetAt) {
				delete(rl.entries, k)
			}
		}
	}
	entry, ok := rl.entries[key]
	if !ok || !now.Before(entry.ResetAt) {
		entry = rateEntry{ResetAt: now.Add(window)}
	}
	if entry.Count >= limit {
		rl.entries[key] = entry
		return false, time.Until(entry.ResetAt)
	}
	entry.Count++
	rl.entries[key] = entry
	return true, 0
}

func (h *Handler) rateLimit(action string, limit int, window time.Duration) fiber.Handler {
	return func(c *fiber.Ctx) error {
		allowed, retryAfter := h.RateLimiter.Allow(c.UserContext(), action, c.IP(), limit, window)
		if !allowed {
			seconds := int(math.Ceil(retryAfter.Seconds()))
			if seconds < 1 {
				seconds = 1
			}
			c.Set("Retry-After", fmt.Sprintf("%d", seconds))
			return c.Status(fiber.StatusTooManyRequests).JSON(fiber.Map{
				"message": "Too many requests. Please try again later.",
			})
		}
		return c.Next()
	}
}

func (h *Handler) setCookie(c *fiber.Ctx, cookie *fiber.Cookie) {
	c.Cookie(cookie)
}

func (h *Handler) clearCookie(c *fiber.Ctx, name, path string, httpOnly bool) {
	c.Cookie(&fiber.Cookie{
		Name:     name,
		Value:    "",
		Expires:  h.now().Add(-24 * time.Hour),
		MaxAge:   -1,
		HTTPOnly: httpOnly,
		Secure:   h.secureCookies(),
		SameSite: "Lax",
		Path:     path,
	})
}

func (h *Handler) ensureDeviceID(c *fiber.Ctx) string {
	raw := strings.TrimSpace(c.Cookies(middleware.DeviceCookieName))
	if parsed, err := uuid.Parse(raw); err == nil {
		return parsed.String()
	}
	deviceID := uuid.NewString()
	h.setCookie(c, &fiber.Cookie{
		Name:     middleware.DeviceCookieName,
		Value:    deviceID,
		Expires:  h.now().Add(DeviceCookieTTL),
		MaxAge:   int(DeviceCookieTTL.Seconds()),
		HTTPOnly: true,
		Secure:   h.secureCookies(),
		SameSite: "Lax",
		Path:     "/api/auth",
	})
	return deviceID
}

func truncateString(value string, max int) string {
	value = strings.TrimSpace(value)
	if len(value) <= max {
		return value
	}
	return value[:max]
}

func deviceNameFromRequest(c *fiber.Ctx) string {
	if requested := truncateString(c.Get("X-Device-Name"), 160); requested != "" {
		return requested
	}
	ua := c.Get("User-Agent")
	lower := strings.ToLower(ua)
	osName := ""
	switch {
	case strings.Contains(lower, "iphone") || strings.Contains(lower, "ipad") || strings.Contains(lower, "ios"):
		osName = "iOS"
	case strings.Contains(lower, "android"):
		osName = "Android"
	case strings.Contains(lower, "windows"):
		osName = "Windows"
	case strings.Contains(lower, "mac os") || strings.Contains(lower, "macintosh"):
		osName = "macOS"
	case strings.Contains(lower, "linux"):
		osName = "Linux"
	}
	browser := ""
	switch {
	case strings.Contains(lower, "edg/"):
		browser = "Edge"
	case strings.Contains(lower, "firefox/"):
		browser = "Firefox"
	case strings.Contains(lower, "chrome/"):
		browser = "Chrome"
	case strings.Contains(lower, "safari/"):
		browser = "Safari"
	}
	switch {
	case browser != "" && osName != "":
		return browser + " on " + osName
	case browser != "":
		return browser
	case osName != "":
		return osName
	case ua != "":
		return truncateString(ua, 160)
	default:
		return "Unknown device"
	}
}

func (h *Handler) setCSRFToken(c *fiber.Ctx, rotate bool) {
	token := ""
	if !rotate {
		token = strings.TrimSpace(c.Cookies(middleware.CSRFCookieName))
	}
	if token == "" {
		generated, err := GenerateOpaqueToken(32)
		if err != nil {
			generated = uuid.NewString()
		}
		token = generated
	}
	h.setCookie(c, &fiber.Cookie{
		Name:     middleware.CSRFCookieName,
		Value:    token,
		Expires:  h.now().Add(RefreshTokenTTL),
		MaxAge:   int(RefreshTokenTTL.Seconds()),
		HTTPOnly: false,
		Secure:   h.secureCookies(),
		SameSite: "Lax",
		Path:     "/",
	})
	c.Set("X-CSRF-Token-Value", token)
}

func (h *Handler) setParticipantSessionCookies(c *fiber.Ctx, accessToken, refreshToken string, rotateCSRF bool) {
	now := h.now()
	h.setCookie(c, &fiber.Cookie{
		Name:     middleware.AccessCookieName,
		Value:    accessToken,
		Expires:  now.Add(AccessTokenTTL),
		MaxAge:   int(AccessTokenTTL.Seconds()),
		HTTPOnly: true,
		Secure:   h.secureCookies(),
		SameSite: "Lax",
		Path:     "/",
	})
	h.setCookie(c, &fiber.Cookie{
		Name:     middleware.RefreshCookieName,
		Value:    refreshToken,
		Expires:  now.Add(RefreshTokenTTL),
		MaxAge:   int(RefreshTokenTTL.Seconds()),
		HTTPOnly: true,
		Secure:   h.secureCookies(),
		SameSite: "Lax",
		Path:     "/api/auth",
	})
	c.Cookie(&fiber.Cookie{
		Name:     middleware.OrganizerCookieName,
		Value:    "",
		Expires:  now.Add(-24 * time.Hour),
		MaxAge:   -1,
		HTTPOnly: false,
		SameSite: "Lax",
		Path:     "/",
	})
	h.setCSRFToken(c, rotateCSRF)
}

func (h *Handler) clearParticipantCookieSet(c *fiber.Ctx) {
	for _, item := range []struct {
		name     string
		path     string
		httpOnly bool
	}{
		{middleware.AccessCookieName, "/", true},
		{middleware.RefreshCookieName, "/api/auth", true},
		{middleware.CSRFCookieName, "/", false},
		{middleware.DeviceCookieName, "/api/auth", true},
		{oauthStateCookieName, "/api/auth", true},
		{oauthReturnToCookieName, "/api/auth", true},
		{oauthTicketCookieName, "/api/auth", true},
	} {
		h.clearCookie(c, item.name, item.path, item.httpOnly)
	}
}

func (h *Handler) clearSessionCookies(c *fiber.Ctx) {
	for _, item := range []struct {
		name     string
		path     string
		httpOnly bool
	}{
		{middleware.AccessCookieName, "/", true},
		{middleware.RefreshCookieName, "/api/auth", true},
		{middleware.CSRFCookieName, "/", false},
	} {
		h.clearCookie(c, item.name, item.path, item.httpOnly)
	}
}
