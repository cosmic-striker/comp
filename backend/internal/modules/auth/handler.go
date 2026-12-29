package auth

import (
	"context"
	"crypto/subtle"
	"errors"
	"fmt"
	"log"
	"math"
	"net/url"
	"regexp"
	"strings"
	"time"

	"github.com/ExoQuest/exoquest-competition-backend-go/internal/config"
	"github.com/ExoQuest/exoquest-competition-backend-go/internal/mailer"
	"github.com/ExoQuest/exoquest-competition-backend-go/internal/middleware"
	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"
	"golang.org/x/crypto/bcrypt"
)

var (
	emailRegex    = regexp.MustCompile(`^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$`)
	usernameRegex = regexp.MustCompile(`^[a-zA-Z0-9_]{3,30}$`)
)

func NewHandler(repo *Repository) *Handler {
	if repo == nil {
		repo = NewRepository()
	}
	h := &Handler{
		Repo:        repo,
		RateLimiter: NewRateLimiter(),
		SendOTP:     mailer.SendParticipantOTPEmail,
	}
	if config.AppConfig != nil {
		h.CorsOrigin = config.AppConfig.CorsOrigin
		h.NodeEnv = config.AppConfig.NodeEnv
		h.OAuthRedirectBaseURL = config.AppConfig.OAuthRedirectBaseURL
		h.OAuthProviders = map[string]OAuthProvider{
			"google": NewGoogleOAuthProvider(config.AppConfig.GoogleClientID, config.AppConfig.GoogleClientSecret),
			"github": NewGitHubOAuthProvider(config.AppConfig.GitHubClientID, config.AppConfig.GitHubClientSecret),
		}
	} else {
		h.OAuthProviders = map[string]OAuthProvider{}
	}
	return h
}

func (h *Handler) RegisterRoutes(app *fiber.App) {
	authGroup := app.Group("/api/auth")
	authGroup.Use(h.OriginGuard)

	authGroup.Post("/register", h.rateLimit("register", 10, 10*time.Minute), h.Register)
	authGroup.Post("/verify-otp", h.rateLimit("verify-otp", 15, 5*time.Minute), h.VerifyOTP)
	authGroup.Post("/otp/resend", h.rateLimit("otp-resend", 5, 10*time.Minute), h.ResendOTP)
	authGroup.Post("/login", h.rateLimit("login", 20, 5*time.Minute), h.Login)
	authGroup.Get("/username-available", h.rateLimit("username-available", 120, time.Minute), h.UsernameAvailable)
	authGroup.Post("/refresh", h.CSRFProtect, h.Refresh)
	authGroup.Post("/logout", h.CSRFProtect, h.Logout)
	authGroup.Get("/me", middleware.AuthRequired, h.Me)
	authGroup.Get("/sessions", middleware.AuthRequired, h.ListSessions)
	authGroup.Delete("/sessions/:id", middleware.AuthRequired, h.CSRFProtect, h.RevokeSession)

	authGroup.Get("/oauth/pending", h.OAuthPending)
	authGroup.Post("/oauth/complete", h.rateLimit("oauth-complete", 20, 10*time.Minute), h.CSRFProtect, h.OAuthComplete)
	authGroup.Get("/oauth/:provider", h.rateLimit("oauth-start", 30, 10*time.Minute), h.OAuthStart)
	authGroup.Get("/oauth/:provider/callback", h.OAuthCallback)

	participantGroup := app.Group("/api/participant")
	participantGroup.Use(h.OriginGuard)
	participantGroup.Post("/register", h.rateLimit("register", 10, 10*time.Minute), h.Register)
	participantGroup.Post("/login", h.rateLimit("login", 20, 5*time.Minute), h.Login)
}

func (h *Handler) otpSecretValue() string {
	return h.otpSecret()
}

func (h *Handler) sendOTP(to, username, code string) error {
	if h.SendOTP != nil {
		return h.SendOTP(to, username, code)
	}
	return mailer.SendParticipantOTPEmail(to, username, code)
}

func normalizeEmail(value string) string {
	return strings.ToLower(strings.TrimSpace(value))
}

func validUsername(value string) bool {
	return usernameRegex.MatchString(value)
}

func validEmail(value string) bool {
	return len(value) <= 254 && emailRegex.MatchString(value)
}

func validatePassword(value string) string {
	if len(value) < 8 {
		return "Password must be at least 8 characters"
	}
	if len(value) > 72 {
		return "Password must be at most 72 characters"
	}
	return ""
}

func userMap(participantID, username, email, avatarURL string) fiber.Map {
	return fiber.Map{
		"id":        participantID,
		"username":  username,
		"email":     email,
		"avatarUrl": avatarURL,
		"role":      "user",
		"level":     1,
		"xp":        0,
	}
}

func (h *Handler) writeError(c *fiber.Ctx, err error) error {
	var cooldown *CooldownError
	if errors.As(err, &cooldown) {
		seconds := int(math.Ceil(cooldown.Until.Sub(h.now()).Seconds()))
		if seconds < 1 {
			seconds = 1
		}
		c.Set("Retry-After", fmt.Sprintf("%d", seconds))
		return c.Status(fiber.StatusTooManyRequests).JSON(fiber.Map{
			"message":    "Too many attempts. Please try again later.",
			"retryAfter": seconds,
		})
	}

	switch {
	case errors.Is(err, ErrEmailTaken), errors.Is(err, ErrUsernameTaken), errors.Is(err, ErrAccountConflict), errors.Is(err, ErrOAuthConflict):
		return c.Status(fiber.StatusConflict).JSON(fiber.Map{"message": err.Error()})
	case errors.Is(err, ErrInvalidCredentials):
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"message": "Invalid email/username or password"})
	case errors.Is(err, ErrEmailNotVerified):
		return c.Status(fiber.StatusForbidden).JSON(fiber.Map{"message": "Please verify your email before logging in", "code": "EMAIL_NOT_VERIFIED"})
	case errors.Is(err, ErrAccountSuspended):
		return c.Status(fiber.StatusForbidden).JSON(fiber.Map{"message": "This account has been suspended"})
	case errors.Is(err, ErrInvalidOTP):
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "Invalid verification code"})
	case errors.Is(err, ErrOTPExpired):
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "Verification code has expired. Please request a new code."})
	case errors.Is(err, ErrOTPNotFound):
		return c.Status(fiber.StatusNotFound).JSON(fiber.Map{"message": "No pending verification found for this email"})
	case errors.Is(err, ErrOTPAlreadyVerified):
		return c.Status(fiber.StatusConflict).JSON(fiber.Map{"message": "This email is already verified"})
	case errors.Is(err, ErrSessionInvalid):
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"message": "Session expired. Please log in again."})
	case errors.Is(err, ErrSessionNotFound):
		return c.Status(fiber.StatusNotFound).JSON(fiber.Map{"message": "Session not found"})
	case errors.Is(err, ErrOAuthProviderNotSet):
		return c.Status(fiber.StatusServiceUnavailable).JSON(fiber.Map{"message": "This sign-in provider is not configured"})
	case errors.Is(err, ErrOAuthExchange):
		return c.Status(fiber.StatusBadGateway).JSON(fiber.Map{"message": "Could not complete sign-in with provider"})
	case errors.Is(err, ErrOAuthEmailUnverified):
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "Your provider account needs a verified email address"})
	default:
		log.Printf("[ParticipantAuth] unexpected error: %v", err)
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Something went wrong. Please try again."})
	}
}

func (h *Handler) issueSession(
	ctx context.Context,
	c *fiber.Ctx,
	participantID, identityID, username, email, avatarURL string,
	touchLoginTime bool,
) (fiber.Map, error) {
	rawRefresh, err := GenerateOpaqueToken(48)
	if err != nil {
		return nil, err
	}
	deviceID := h.ensureDeviceID(c)
	now := h.now()
	userAgent := truncateString(c.Get("User-Agent"), 512)
	ipAddress := truncateString(c.IP(), 64)
	sessionID, err := h.Repo.CreateSession(ctx, SessionCreateParams{
		ParticipantID:  participantID,
		IdentityID:     identityID,
		DeviceID:       deviceID,
		DeviceName:     deviceNameFromRequest(c),
		UserAgent:      userAgent,
		IPAddress:      ipAddress,
		RefreshHash:    HashRefreshToken(rawRefresh),
		ExpiresAt:      now.Add(RefreshTokenTTL),
		Now:            now,
		TouchLoginTime: touchLoginTime,
	})
	if err != nil {
		return nil, err
	}
	accessToken, err := middleware.GenerateParticipantAccessToken(participantID, username, email, sessionID)
	if err != nil {
		cleanupCtx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
		_ = h.Repo.RevokeSessionByID(cleanupCtx, sessionID, now)
		cancel()
		return nil, err
	}
	h.setParticipantSessionCookies(c, accessToken, rawRefresh, true)
	return userMap(participantID, username, email, avatarURL), nil
}

type registerRequest struct {
	Username    string `json:"username"`
	Email       string `json:"email"`
	Password    string `json:"password"`
	CountryCode string `json:"countryCode"`
	Institution string `json:"institution"`
}

func (h *Handler) Register(c *fiber.Ctx) error {
	var req registerRequest
	if err := c.BodyParser(&req); err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "Invalid request body"})
	}
	req.Username = strings.TrimSpace(req.Username)
	req.Email = normalizeEmail(req.Email)
	req.CountryCode = strings.ToUpper(strings.TrimSpace(req.CountryCode))
	req.Institution = strings.TrimSpace(req.Institution)
	if len(req.CountryCode) != 2 {
		req.CountryCode = "US"
	}
	if !validUsername(req.Username) {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "Username must be 3-30 characters using letters, numbers, or underscores"})
	}
	if !validEmail(req.Email) {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "Valid email address is required"})
	}
	if msg := validatePassword(req.Password); msg != "" {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": msg})
	}
	if len(req.Institution) > 180 {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "Institution must be at most 180 characters"})
	}

	passwordHash, err := bcrypt.GenerateFromPassword([]byte(req.Password), bcrypt.DefaultCost)
	if err != nil {
		return h.writeError(c, err)
	}
	salt, code, codeHash, err := NewOTP(h.otpSecretValue())
	if err != nil {
		return h.writeError(c, err)
	}

	ctx, cancel := context.WithTimeout(c.UserContext(), 10*time.Second)
	defer cancel()
	if _, _, _, err := h.Repo.RegisterPending(
		ctx, req.Username, req.Email, string(passwordHash), req.CountryCode, req.Institution,
		salt, codeHash, h.now(),
	); err != nil {
		return h.writeError(c, err)
	}

	emailSent := true
	if err := h.sendOTP(req.Email, req.Username, code); err != nil {
		emailSent = false
		log.Printf("[ParticipantAuth] failed to send registration OTP: %v", err)
	}

	message := "Registration successful. Please check your email for the verification code."
	if !emailSent {
		message = "Account created, but we could not send the verification email. Please request a new code."
	}
	return c.Status(fiber.StatusCreated).JSON(fiber.Map{
		"message":   message,
		"emailSent": emailSent,
		"email":     req.Email,
	})
}

type verifyOTPRequest struct {
	Email string `json:"email"`
	OTP   string `json:"otp"`
}

func (h *Handler) VerifyOTP(c *fiber.Ctx) error {
	var req verifyOTPRequest
	if err := c.BodyParser(&req); err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "Invalid request body"})
	}
	req.Email = normalizeEmail(req.Email)
	req.OTP = strings.TrimSpace(req.OTP)
	if !validEmail(req.Email) {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "Valid email address is required"})
	}
	if req.OTP == "" {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "Verification code is required"})
	}

	ctx, cancel := context.WithTimeout(c.UserContext(), 10*time.Second)
	defer cancel()
	result, err := h.Repo.VerifyOTP(ctx, req.Email, req.OTP, h.otpSecretValue(), h.now())
	if err != nil {
		return h.writeError(c, err)
	}
	user, err := h.issueSession(
		ctx, c, result.ParticipantID, result.IdentityID, result.Username, result.Email, result.AvatarURL, true,
	)
	if err != nil {
		return h.writeError(c, err)
	}
	return c.JSON(fiber.Map{"message": "Email verified successfully", "user": user})
}

type resendOTPRequest struct {
	Email string `json:"email"`
}

func (h *Handler) ResendOTP(c *fiber.Ctx) error {
	var req resendOTPRequest
	if err := c.BodyParser(&req); err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "Invalid request body"})
	}
	req.Email = normalizeEmail(req.Email)
	if !validEmail(req.Email) {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "Valid email address is required"})
	}

	ctx, cancel := context.WithTimeout(c.UserContext(), 10*time.Second)
	defer cancel()
	out, err := h.Repo.ResendOTP(ctx, req.Email, h.now())
	if err != nil {
		return h.writeError(c, err)
	}
	code := CodeForOTPSalt(h.otpSecretValue(), out.CodeSalt)
	if err := h.sendOTP(out.Email, out.Username, code); err != nil {
		log.Printf("[ParticipantAuth] failed to resend registration OTP: %v", err)
		return c.Status(fiber.StatusBadGateway).JSON(fiber.Map{"message": "Could not send verification email. Please try again."})
	}
	return c.JSON(fiber.Map{
		"message": "A new verification code has been sent.",
		"email":   out.Email,
	})
}

type loginRequest struct {
	Login    string `json:"login"`
	Password string `json:"password"`
}

func (h *Handler) Login(c *fiber.Ctx) error {
	var req loginRequest
	if err := c.BodyParser(&req); err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "Invalid request body"})
	}
	req.Login = strings.TrimSpace(req.Login)
	if req.Login == "" || req.Password == "" {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "Email/username and password are required"})
	}

	ctx, cancel := context.WithTimeout(c.UserContext(), 10*time.Second)
	defer cancel()
	identity, err := h.Repo.FindIdentityForLogin(ctx, req.Login)
	if err != nil {
		return h.writeError(c, err)
	}
	if identity.PasswordHash == "" {
		return h.writeError(c, ErrInvalidCredentials)
	}
	if err := bcrypt.CompareHashAndPassword([]byte(identity.PasswordHash), []byte(req.Password)); err != nil {
		return h.writeError(c, ErrInvalidCredentials)
	}
	if identity.Status == "suspended" || identity.Status == "disabled" {
		return h.writeError(c, ErrAccountSuspended)
	}
	if identity.Status != "active" || identity.EmailVerifiedAt == nil {
		return h.writeError(c, ErrEmailNotVerified)
	}
	user, err := h.issueSession(
		ctx, c, identity.ParticipantID, identity.ID, identity.Username, identity.Email, identity.AvatarURL, true,
	)
	if err != nil {
		return h.writeError(c, err)
	}
	return c.JSON(fiber.Map{"message": "Login successful", "user": user})
}

func (h *Handler) Refresh(c *fiber.Ctx) error {
	rawRefresh := strings.TrimSpace(c.Cookies(middleware.RefreshCookieName))
	if rawRefresh == "" {
		return h.writeError(c, ErrSessionInvalid)
	}
	ctx, cancel := context.WithTimeout(c.UserContext(), 10*time.Second)
	defer cancel()
	now := h.now()
	user, err := h.Repo.RefreshSession(ctx, HashRefreshToken(rawRefresh), now, now.Add(RefreshTokenTTL))
	if err != nil {
		h.clearCookie(c, middleware.AccessCookieName, "/", true)
		h.clearCookie(c, middleware.RefreshCookieName, "/api/auth", true)
		return h.writeError(c, err)
	}
	accessToken, err := middleware.GenerateParticipantAccessToken(user.ParticipantID, user.Username, user.Email, user.SessionID)
	if err != nil {
		return h.writeError(c, err)
	}
	h.setParticipantSessionCookies(c, accessToken, rawRefresh, false)
	return c.JSON(fiber.Map{
		"message": "Session refreshed",
		"user":    userMap(user.ParticipantID, user.Username, user.Email, user.AvatarURL),
	})
}

func (h *Handler) Logout(c *fiber.Ctx) error {
	ctx, cancel := context.WithTimeout(c.UserContext(), 5*time.Second)
	defer cancel()
	now := h.now()
	rawRefresh := strings.TrimSpace(c.Cookies(middleware.RefreshCookieName))
	if rawRefresh != "" {
		if err := h.Repo.RevokeSessionByHash(ctx, HashRefreshToken(rawRefresh), now); err != nil {
			log.Printf("[ParticipantAuth] logout revoke by refresh failed: %v", err)
		}
	}
	if accessToken := c.Cookies(middleware.AccessCookieName); accessToken != "" && config.AppConfig != nil {
		if claims, err := middleware.ParseToken(accessToken, config.AppConfig.JWTSecret); err == nil && claims.SessionID != "" {
			if err := h.Repo.RevokeSessionByID(ctx, claims.SessionID, now); err != nil {
				log.Printf("[ParticipantAuth] logout revoke by session failed: %v", err)
			}
		}
	}
	h.clearSessionCookies(c)
	return c.JSON(fiber.Map{"success": true, "message": "Logged out"})
}

func (h *Handler) currentClaims(c *fiber.Ctx) (*middleware.JWTClaims, bool) {
	claims, ok := c.Locals("user").(*middleware.JWTClaims)
	return claims, ok && claims != nil
}

func (h *Handler) Me(c *fiber.Ctx) error {
	claims, ok := h.currentClaims(c)
	if !ok {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"message": "Authentication required"})
	}
	if claims.SessionID != "" {
		ctx, cancel := context.WithTimeout(c.UserContext(), 5*time.Second)
		defer cancel()
		user, err := h.Repo.GetSessionUser(ctx, claims.SessionID, h.now())
		if err != nil {
			if errors.Is(err, ErrSessionInvalid) {
				h.clearSessionCookies(c)
			}
			return h.writeError(c, err)
		}
		return c.JSON(fiber.Map{"user": userMap(user.ParticipantID, user.Username, user.Email, user.AvatarURL)})
	}
	userID := claims.UserID
	if userID == "" {
		userID = claims.LegacyID
	}
	role := claims.Role
	if role == "" {
		role = "user"
	}
	return c.JSON(fiber.Map{
		"user": fiber.Map{
			"id":            userID,
			"username":      claims.Username,
			"email":         claims.Email,
			"role":          role,
			"competitionId": claims.CompetitionID,
			"level":         1,
			"xp":            0,
		},
	})
}

func (h *Handler) ListSessions(c *fiber.Ctx) error {
	claims, ok := h.currentClaims(c)
	if !ok {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"message": "Authentication required"})
	}
	if claims.SessionID == "" {
		return c.JSON(fiber.Map{"sessions": []SessionInfo{}})
	}
	userID := claims.UserID
	if userID == "" {
		userID = claims.LegacyID
	}
	ctx, cancel := context.WithTimeout(c.UserContext(), 5*time.Second)
	defer cancel()
	sessions, err := h.Repo.ListSessions(ctx, userID, claims.SessionID, h.now())
	if err != nil {
		return h.writeError(c, err)
	}
	return c.JSON(fiber.Map{"sessions": sessions})
}

func (h *Handler) RevokeSession(c *fiber.Ctx) error {
	claims, ok := h.currentClaims(c)
	if !ok {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"message": "Authentication required"})
	}
	sessionID := strings.TrimSpace(c.Params("id"))
	if sessionID == "" {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "Session id is required"})
	}
	if _, err := uuid.Parse(sessionID); err != nil {
		return h.writeError(c, ErrSessionNotFound)
	}
	userID := claims.UserID
	if userID == "" {
		userID = claims.LegacyID
	}
	ctx, cancel := context.WithTimeout(c.UserContext(), 5*time.Second)
	defer cancel()
	revoked, err := h.Repo.RevokeSessionForParticipant(ctx, userID, sessionID, h.now())
	if err != nil {
		return h.writeError(c, err)
	}
	if !revoked {
		return h.writeError(c, ErrSessionNotFound)
	}
	currentRevoked := claims.SessionID == sessionID
	if currentRevoked {
		h.clearSessionCookies(c)
	}
	return c.JSON(fiber.Map{
		"success":               true,
		"message":               "Session revoked",
		"currentSessionRevoked": currentRevoked,
	})
}

func (h *Handler) UsernameAvailable(c *fiber.Ctx) error {
	username := strings.TrimSpace(c.Query("username"))
	if !validUsername(username) {
		return c.JSON(fiber.Map{
			"available": false,
			"username":  username,
			"message":   "Username must be 3-30 characters using letters, numbers, or underscores",
		})
	}
	ctx, cancel := context.WithTimeout(c.UserContext(), 5*time.Second)
	defer cancel()
	exists, err := h.Repo.UsernameExists(ctx, username)
	if err != nil {
		return h.writeError(c, err)
	}
	return c.JSON(fiber.Map{"available": !exists, "username": username})
}

func (h *Handler) oauthBaseURL() string {
	if strings.TrimSpace(h.OAuthRedirectBaseURL) != "" {
		return strings.TrimRight(strings.TrimSpace(h.OAuthRedirectBaseURL), "/")
	}
	if config.AppConfig != nil {
		if strings.TrimSpace(config.AppConfig.OAuthRedirectBaseURL) != "" {
			return strings.TrimRight(strings.TrimSpace(config.AppConfig.OAuthRedirectBaseURL), "/")
		}
		if strings.TrimSpace(config.AppConfig.FrontendURL) != "" {
			return strings.TrimRight(strings.TrimSpace(config.AppConfig.FrontendURL), "/")
		}
	}
	return "http://localhost:3002"
}

func (h *Handler) oauthProvider(name string) (OAuthProvider, error) {
	name = strings.ToLower(strings.TrimSpace(name))
	if name != "google" && name != "github" {
		return nil, ErrOAuthProviderNotSet
	}
	if h.OAuthProviders == nil {
		return nil, ErrOAuthProviderNotSet
	}
	provider := h.OAuthProviders[name]
	if provider == nil || !provider.Configured() {
		return nil, ErrOAuthProviderNotSet
	}
	return provider, nil
}

func (h *Handler) redirectOAuthError(c *fiber.Ctx, providerName, reason, returnTo string) error {
	h.clearOAuthStateCookies(c)
	h.clearOAuthTicketCookie(c)
	params := url.Values{}
	params.Set("oauth", "error")
	if providerName != "" {
		params.Set("provider", providerName)
	}
	if reason != "" {
		params.Set("reason", reason)
	}
	if returnTo != "" {
		params.Set("returnTo", safeReturnTo(returnTo))
	}
	return c.Redirect(h.oauthBaseURL()+"/login?"+params.Encode(), fiber.StatusFound)
}

func (h *Handler) OAuthStart(c *fiber.Ctx) error {
	providerName := strings.ToLower(strings.TrimSpace(c.Params("provider")))
	provider, err := h.oauthProvider(providerName)
	if err != nil {
		return h.writeError(c, err)
	}
	state, err := GenerateStateNonce(providerName)
	if err != nil {
		return h.writeError(c, err)
	}
	returnTo := safeReturnTo(c.Query("returnTo"))
	h.clearOAuthTicketCookie(c)
	h.setOAuthStateCookies(c, state, returnTo)
	h.setCSRFToken(c, false)
	redirectURI := h.oauthBaseURL() + "/api/auth/oauth/" + providerName + "/callback"
	return c.Redirect(provider.AuthorizeURL(state, redirectURI), fiber.StatusFound)
}

func (h *Handler) OAuthCallback(c *fiber.Ctx) error {
	providerName := strings.ToLower(strings.TrimSpace(c.Params("provider")))
	returnTo := safeReturnTo(c.Cookies(oauthReturnToCookieName))
	provider, err := h.oauthProvider(providerName)
	if err != nil {
		return h.redirectOAuthError(c, providerName, "not_configured", returnTo)
	}

	if providerError := strings.TrimSpace(c.Query("error")); providerError != "" {
		reason := "provider"
		if providerError == "access_denied" {
			reason = "denied"
		}
		return h.redirectOAuthError(c, providerName, reason, returnTo)
	}

	stateCookie := strings.TrimSpace(c.Cookies(oauthStateCookieName))
	stateQuery := strings.TrimSpace(c.Query("state"))
	if stateCookie == "" || stateQuery == "" ||
		subtle.ConstantTimeCompare([]byte(stateCookie), []byte(stateQuery)) != 1 ||
		!strings.HasPrefix(stateQuery, providerName+".") {
		return h.redirectOAuthError(c, providerName, "state", returnTo)
	}
	code := strings.TrimSpace(c.Query("code"))
	if code == "" {
		return h.redirectOAuthError(c, providerName, "missing_code", returnTo)
	}
	h.clearOAuthStateCookies(c)

	exchangeCtx, cancel := context.WithTimeout(c.UserContext(), 15*time.Second)
	defer cancel()
	profile, err := provider.Exchange(exchangeCtx, code, h.oauthBaseURL()+"/api/auth/oauth/"+providerName+"/callback")
	if err != nil {
		if errors.Is(err, ErrOAuthEmailUnverified) {
			return h.redirectOAuthError(c, providerName, "email_unverified", returnTo)
		}
		log.Printf("[ParticipantAuth] oauth exchange failed provider=%s: %v", providerName, err)
		return h.redirectOAuthError(c, providerName, "provider", returnTo)
	}
	profile.Provider = providerName
	if strings.TrimSpace(profile.Email) == "" || !profile.EmailVerified {
		return h.redirectOAuthError(c, providerName, "email_unverified", returnTo)
	}

	ctx, cancelDB := context.WithTimeout(c.UserContext(), 10*time.Second)
	defer cancelDB()
	now := h.now()

	oauthIdentity, err := h.Repo.FindOAuthIdentity(ctx, providerName, profile.ProviderUserID)
	if err == nil && oauthIdentity != nil {
		if oauthIdentity.Status == "suspended" || oauthIdentity.Status == "disabled" {
			return h.redirectOAuthError(c, providerName, "account_suspended", returnTo)
		}
		if oauthIdentity.Status == "pending_verification" {
			if linkErr := h.Repo.LinkOAuthIdentity(ctx, providerName, profile.ProviderUserID, profile.Email,
				oauthIdentity.ParticipantID, oauthIdentity.IdentityID, profile.AvatarURL, now); linkErr != nil {
				if errors.Is(linkErr, ErrAccountSuspended) {
					return h.redirectOAuthError(c, providerName, "account_suspended", returnTo)
				}
				if errors.Is(linkErr, ErrOAuthConflict) {
					return h.redirectOAuthError(c, providerName, "conflict", returnTo)
				}
				log.Printf("[ParticipantAuth] oauth activate failed: %v", linkErr)
				return h.redirectOAuthError(c, providerName, "server", returnTo)
			}
		}
		if _, issueErr := h.issueSession(ctx, c, oauthIdentity.ParticipantID, oauthIdentity.IdentityID,
			oauthIdentity.Username, oauthIdentity.Email, oauthIdentity.AvatarURL, true); issueErr != nil {
			log.Printf("[ParticipantAuth] oauth session failed: %v", issueErr)
			return h.redirectOAuthError(c, providerName, "server", returnTo)
		}
		h.clearOAuthTicketCookie(c)
		return c.Redirect(h.oauthBaseURL()+returnTo, fiber.StatusFound)
	}
	if err != nil && !errors.Is(err, ErrOAuthIdentityFound) {
		log.Printf("[ParticipantAuth] oauth lookup failed: %v", err)
		return h.redirectOAuthError(c, providerName, "server", returnTo)
	}

	identity, err := h.Repo.FindIdentityByEmail(ctx, profile.Email)
	if err == nil && identity != nil {
		if identity.Status == "suspended" || identity.Status == "disabled" {
			return h.redirectOAuthError(c, providerName, "account_suspended", returnTo)
		}
		if linkErr := h.Repo.LinkOAuthIdentity(ctx, providerName, profile.ProviderUserID, profile.Email,
			identity.ParticipantID, identity.ID, profile.AvatarURL, now); linkErr != nil {
			if errors.Is(linkErr, ErrAccountSuspended) {
				return h.redirectOAuthError(c, providerName, "account_suspended", returnTo)
			}
			if errors.Is(linkErr, ErrOAuthConflict) {
				return h.redirectOAuthError(c, providerName, "conflict", returnTo)
			}
			log.Printf("[ParticipantAuth] oauth link failed: %v", linkErr)
			return h.redirectOAuthError(c, providerName, "server", returnTo)
		}
		avatarURL := identity.AvatarURL
		if avatarURL == "" {
			avatarURL = profile.AvatarURL
		}
		if _, issueErr := h.issueSession(ctx, c, identity.ParticipantID, identity.ID,
			identity.Username, identity.Email, avatarURL, false); issueErr != nil {
			log.Printf("[ParticipantAuth] oauth session failed: %v", issueErr)
			return h.redirectOAuthError(c, providerName, "server", returnTo)
		}
		h.clearOAuthTicketCookie(c)
		return c.Redirect(h.oauthBaseURL()+returnTo, fiber.StatusFound)
	}
	if err != nil && !errors.Is(err, ErrOAuthIdentityFound) {
		log.Printf("[ParticipantAuth] oauth email lookup failed: %v", err)
		return h.redirectOAuthError(c, providerName, "server", returnTo)
	}

	ticket, err := h.signOAuthTicket(profile, now)
	if err != nil {
		log.Printf("[ParticipantAuth] oauth ticket sign failed: %v", err)
		return h.redirectOAuthError(c, providerName, "server", returnTo)
	}
	h.setCSRFToken(c, false)
	h.setOAuthTicketCookie(c, ticket)
	params := url.Values{}
	params.Set("oauth", "onboarding")
	params.Set("returnTo", returnTo)
	return c.Redirect(h.oauthBaseURL()+"/login?"+params.Encode(), fiber.StatusFound)
}

func (h *Handler) OAuthPending(c *fiber.Ctx) error {
	ticket := strings.TrimSpace(c.Cookies(oauthTicketCookieName))
	claims, err := h.parseOAuthTicket(ticket, h.now())
	if err != nil {
		h.clearOAuthTicketCookie(c)
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{
			"message": "OAuth session expired. Please sign in again.",
			"code":    "OAUTH_TICKET_INVALID",
		})
	}
	return c.JSON(fiber.Map{
		"provider":  claims.Provider,
		"email":     claims.Email,
		"avatarUrl": claims.AvatarURL,
	})
}

type oauthCompleteRequest struct {
	Username string `json:"username"`
}

func (h *Handler) OAuthComplete(c *fiber.Ctx) error {
	var req oauthCompleteRequest
	if err := c.BodyParser(&req); err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "Invalid request body"})
	}
	req.Username = strings.TrimSpace(req.Username)
	ticket := strings.TrimSpace(c.Cookies(oauthTicketCookieName))
	claims, err := h.parseOAuthTicket(ticket, h.now())
	if err != nil {
		h.clearOAuthTicketCookie(c)
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{
			"message": "OAuth session expired. Please sign in again.",
			"code":    "OAUTH_TICKET_INVALID",
		})
	}
	if claims.Provider != "google" && claims.Provider != "github" {
		h.clearOAuthTicketCookie(c)
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"message": "Invalid OAuth session"})
	}
	if !validUsername(req.Username) {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "Username must be 3-30 characters using letters, numbers, or underscores"})
	}

	ctx, cancel := context.WithTimeout(c.UserContext(), 10*time.Second)
	defer cancel()
	participantID, identityID, err := h.Repo.CreateOAuthParticipant(
		ctx, claims.Provider, claims.ProviderUserID, claims.Email, req.Username, claims.AvatarURL, h.now(),
	)
	if err != nil {
		return h.writeError(c, err)
	}
	h.clearOAuthTicketCookie(c)
	user, err := h.issueSession(ctx, c, participantID, identityID, req.Username, normalizeEmail(claims.Email), claims.AvatarURL, false)
	if err != nil {
		return h.writeError(c, err)
	}
	return c.JSON(fiber.Map{"message": "Account created", "user": user})
}
