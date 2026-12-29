package auth

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/ExoQuest/exoquest-competition-backend-go/internal/config"
	"github.com/ExoQuest/exoquest-competition-backend-go/internal/database"
	"github.com/ExoQuest/exoquest-competition-backend-go/internal/middleware"
	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
)

type otpCapture struct {
	mu       sync.Mutex
	sends    int
	lastTo   string
	lastUser string
	lastCode string
}

func (c *otpCapture) send(to, username, code string) error {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.sends++
	c.lastTo = to
	c.lastUser = username
	c.lastCode = code
	return nil
}

func (c *otpCapture) code() string {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.lastCode
}

type authTestEnv struct {
	app     *fiber.App
	handler *Handler
	pool    *pgxpool.Pool
	otp     *otpCapture
	now     *time.Time
}

func (e *authTestEnv) advance(d time.Duration) {
	*e.now = e.now.Add(d)
}

type cookieJar map[string]string

type fakeOAuthProvider struct {
	name            string
	profile         *OAuthProfile
	exchangeErr     error
	exchangeCalls   int
	lastState       string
	lastRedirectURI string
	lastCode        string
}

func (f *fakeOAuthProvider) Name() string     { return f.name }
func (f *fakeOAuthProvider) Configured() bool { return true }
func (f *fakeOAuthProvider) AuthorizeURL(state, redirectURI string) string {
	f.lastState = state
	f.lastRedirectURI = redirectURI
	return "https://provider.test/authorize?state=" + state
}
func (f *fakeOAuthProvider) Exchange(ctx context.Context, code, redirectURI string) (*OAuthProfile, error) {
	f.exchangeCalls++
	f.lastCode = code
	f.lastRedirectURI = redirectURI
	if f.exchangeErr != nil {
		return nil, f.exchangeErr
	}
	if f.profile == nil {
		return nil, ErrOAuthExchange
	}
	copied := *f.profile
	return &copied, nil
}

func setupAuthTest(t *testing.T) *authTestEnv {
	t.Helper()
	if os.Getenv("COMPETITION_DATABASE_URL") == "" {
		_ = os.Setenv("COMPETITION_DATABASE_URL", "postgresql://exoquest_comp_admin:comp_secret_password@127.0.0.1:5433/exoquest_competition?sslmode=disable")
	}
	if database.CompPool != nil {
		database.ClosePostgres()
		database.CompPool = nil
	}
	if err := database.ConnectPostgres(); err != nil {
		t.Fatalf("connect test database: %v", err)
	}
	oldConfig := config.AppConfig
	oldValidator := middleware.SessionValidator
	secret := "01234567890123456789012345678901"
	config.AppConfig = &config.Config{
		NodeEnv:              "test",
		JWTSecret:            secret,
		JWTRefreshSecret:     secret,
		OTPSecret:            secret,
		CorsOrigin:           "http://frontend.test",
		ApiPublicURL:         "http://api.test",
		FrontendURL:          "http://frontend.test",
		OAuthRedirectBaseURL: "http://frontend.test",
	}

	repo := NewRepository()
	capture := &otpCapture{}
	now := time.Now().UTC()
	handler := NewHandler(repo)
	handler.OTPSecret = secret
	handler.Now = func() time.Time { return now }
	handler.CorsOrigin = "http://frontend.test"
	handler.NodeEnv = "test"
	handler.OAuthRedirectBaseURL = "http://frontend.test"
	handler.SendOTP = capture.send
	handler.OAuthProviders = map[string]OAuthProvider{}

	app := fiber.New()
	handler.RegisterRoutes(app)
	middleware.SetSessionValidator(NewSessionValidator(repo))

	env := &authTestEnv{app: app, handler: handler, pool: database.CompPool, otp: capture, now: &now}
	t.Cleanup(func() {
		middleware.SetSessionValidator(oldValidator)
		config.AppConfig = oldConfig
		database.ClosePostgres()
		database.CompPool = nil
	})
	return env
}

func cleanupAuthEmail(t *testing.T, pool *pgxpool.Pool, email string) {
	t.Helper()
	t.Cleanup(func() {
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		_, _ = pool.Exec(ctx, `
			DELETE FROM competition.participants
			WHERE id IN (SELECT participant_id FROM competition.participant_identities WHERE email = $1)
		`, email)
	})
}

func updateJar(jar cookieJar, resp *http.Response) {
	if jar == nil {
		return
	}
	for _, c := range resp.Cookies() {
		if c.MaxAge < 0 || c.Value == "" || (!c.Expires.IsZero() && !c.Expires.After(time.Now())) {
			delete(jar, c.Name)
			continue
		}
		jar[c.Name] = c.Value
	}
}

func doAuthRequest(t *testing.T, app *fiber.App, method, path, body string, jar cookieJar, headers map[string]string) (int, string, *http.Response) {
	t.Helper()
	var reader io.Reader
	if body != "" {
		reader = strings.NewReader(body)
	}
	req := httptest.NewRequest(method, path, reader)
	if body != "" {
		req.Header.Set("Content-Type", "application/json")
	}
	if len(jar) > 0 {
		parts := make([]string, 0, len(jar))
		for name, value := range jar {
			parts = append(parts, name+"="+value)
		}
		req.Header.Set("Cookie", strings.Join(parts, "; "))
	}
	for key, value := range headers {
		req.Header.Set(key, value)
	}
	resp, err := app.Test(req, 10000)
	if err != nil {
		t.Fatalf("%s %s failed: %v", method, path, err)
	}
	defer resp.Body.Close()
	raw, err := io.ReadAll(resp.Body)
	if err != nil {
		t.Fatalf("read response body: %v", err)
	}
	updateJar(jar, resp)
	return resp.StatusCode, string(raw), resp
}

func decodeBody(t *testing.T, body string) map[string]any {
	t.Helper()
	var out map[string]any
	if err := json.Unmarshal([]byte(body), &out); err != nil {
		t.Fatalf("decode body %q: %v", body, err)
	}
	return out
}

func cookieFromResponse(resp *http.Response, name string) *http.Cookie {
	for _, c := range resp.Cookies() {
		if c.Name == name {
			return c
		}
	}
	return nil
}

func wrongOTP(code string) string {
	if code == "000000" {
		return "111111"
	}
	return "000000"
}

func registerAndVerify(t *testing.T, env *authTestEnv, jar cookieJar, email, username, password string) string {
	t.Helper()
	status, body, _ := doAuthRequest(t, env.app, "POST", "/api/auth/register",
		`{"username":"`+username+`","email":"`+email+`","password":"`+password+`"}`, jar, nil)
	if status != http.StatusCreated {
		t.Fatalf("register: status=%d body=%s", status, body)
	}
	code := env.otp.code()
	status, body, _ = doAuthRequest(t, env.app, "POST", "/api/auth/verify-otp",
		`{"email":"`+email+`","otp":"`+code+`"}`, jar, nil)
	if status != http.StatusOK {
		t.Fatalf("verify: status=%d body=%s", status, body)
	}
	return code
}

func TestParticipantRegistrationOTPSessionLifecycle(t *testing.T) {
	env := setupAuthTest(t)
	email := "reg-" + uuid.NewString() + "@example.test"
	username := "u_" + strings.ReplaceAll(uuid.NewString(), "-", "")[:12]
	password := "Password123!"
	cleanupAuthEmail(t, env.pool, email)
	jar := cookieJar{}

	status, body, _ := doAuthRequest(t, env.app, "POST", "/api/auth/register",
		`{"username":"`+username+`","email":"`+email+`","password":"`+password+`","countryCode":"in","institution":"Test University"}`, jar, nil)
	if status != http.StatusCreated {
		t.Fatalf("register: status=%d body=%s", status, body)
	}
	regBody := decodeBody(t, body)
	if regBody["emailSent"] != true {
		t.Fatalf("expected emailSent=true, body=%s", body)
	}
	code := env.otp.code()
	if len(code) != 6 {
		t.Fatalf("expected 6 digit OTP, got %q", code)
	}

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	var participantID, identityID, identityStatus, passwordHash, codeSalt, codeHash string
	var emailVerifiedAt, consumedAt *time.Time
	var otpExpires time.Time
	err := env.pool.QueryRow(ctx, `
		SELECT pi.id::text, pi.participant_id::text, pi.status, pi.email_verified_at,
		       pi.password_hash, o.code_salt, o.code_hash, o.expires_at, o.consumed_at
		FROM competition.participant_identities pi
		JOIN competition.participant_email_otps o ON o.identity_id = pi.id
		WHERE pi.email = $1
		ORDER BY o.created_at DESC
		LIMIT 1
	`, email).Scan(&identityID, &participantID, &identityStatus, &emailVerifiedAt,
		&passwordHash, &codeSalt, &codeHash, &otpExpires, &consumedAt)
	if err != nil {
		t.Fatalf("read registered identity: %v", err)
	}
	if identityStatus != "pending_verification" || emailVerifiedAt != nil || consumedAt != nil {
		t.Fatalf("unexpected pending state status=%q verified=%v consumed=%v", identityStatus, emailVerifiedAt, consumedAt)
	}
	if passwordHash == password || passwordHash == "" {
		t.Fatalf("password was not hashed")
	}
	if codeSalt == code || codeHash == code || codeHash == "" {
		t.Fatalf("OTP was not stored as salt/hash")
	}
	if otpExpires.Sub(*env.now) < OTPTTL-2*time.Second || otpExpires.Sub(*env.now) > OTPTTL+2*time.Second {
		t.Fatalf("unexpected OTP expiry %v (now %v)", otpExpires, *env.now)
	}
	var storedCountry string
	var storedInstitution string
	if err := env.pool.QueryRow(ctx, `
		SELECT country_code::text, COALESCE(institution, '')
		FROM competition.participants WHERE id = $1
	`, participantID).Scan(&storedCountry, &storedInstitution); err != nil {
		t.Fatalf("read participant profile: %v", err)
	}
	if strings.TrimSpace(storedCountry) != "IN" || storedInstitution != "Test University" {
		t.Fatalf("unexpected participant profile country=%q institution=%q", storedCountry, storedInstitution)
	}

	// Resend must reuse the same active OTP.
	status, body, _ = doAuthRequest(t, env.app, "POST", "/api/auth/otp/resend", `{"email":"`+email+`"}`, jar, nil)
	if status != http.StatusOK {
		t.Fatalf("resend: status=%d body=%s", status, body)
	}
	if env.otp.sends != 2 || env.otp.code() != code {
		t.Fatalf("resend did not reuse active OTP: sends=%d old=%q new=%q", env.otp.sends, code, env.otp.code())
	}

	// Pending users cannot log in; wrong passwords are rejected.
	status, body, _ = doAuthRequest(t, env.app, "POST", "/api/auth/login",
		`{"login":"`+email+`","password":"`+password+`"}`, jar, nil)
	if status != http.StatusForbidden || !strings.Contains(body, "EMAIL_NOT_VERIFIED") {
		t.Fatalf("pending login: status=%d body=%s", status, body)
	}
	status, body, _ = doAuthRequest(t, env.app, "POST", "/api/auth/login",
		`{"login":"`+email+`","password":"wrong-password"}`, jar, nil)
	if status != http.StatusUnauthorized {
		t.Fatalf("wrong password login: status=%d body=%s", status, body)
	}

	// Five wrong attempts inside the window lock verification and resend.
	env.advance(time.Minute)
	for i := 0; i < OTPMaxFailedAttempts; i++ {
		status, body, _ = doAuthRequest(t, env.app, "POST", "/api/auth/verify-otp",
			`{"email":"`+email+`","otp":"`+wrongOTP(code)+`"}`, jar, nil)
		if i < OTPMaxFailedAttempts-1 && status != http.StatusBadRequest {
			t.Fatalf("wrong OTP attempt %d: status=%d body=%s", i+1, status, body)
		}
		if i == OTPMaxFailedAttempts-1 && status != http.StatusTooManyRequests {
			t.Fatalf("fifth wrong OTP attempt: status=%d body=%s", status, body)
		}
	}
	status, body, _ = doAuthRequest(t, env.app, "POST", "/api/auth/otp/resend", `{"email":"`+email+`"}`, jar, nil)
	if status != http.StatusTooManyRequests {
		t.Fatalf("resend during cooldown: status=%d body=%s", status, body)
	}
	status, body, _ = doAuthRequest(t, env.app, "POST", "/api/auth/verify-otp",
		`{"email":"`+email+`","otp":"`+code+`"}`, jar, nil)
	if status != http.StatusTooManyRequests {
		t.Fatalf("verify during cooldown: status=%d body=%s", status, body)
	}

	// After cooldown, resend extends the OTP and verification issues a session.
	env.advance(OTPCooldown + time.Second)
	status, body, _ = doAuthRequest(t, env.app, "POST", "/api/auth/otp/resend", `{"email":"`+email+`"}`, jar, nil)
	if status != http.StatusOK {
		t.Fatalf("resend after cooldown: status=%d body=%s", status, body)
	}
	if env.otp.code() != code {
		t.Fatalf("resend after cooldown changed OTP")
	}
	env.advance(time.Second)
	status, body, resp := doAuthRequest(t, env.app, "POST", "/api/auth/verify-otp",
		`{"email":"`+email+`","otp":"`+code+`"}`, jar, nil)
	if status != http.StatusOK {
		t.Fatalf("verify: status=%d body=%s", status, body)
	}
	if user, ok := decodeBody(t, body)["user"].(map[string]any); !ok || user["username"] != username {
		t.Fatalf("unexpected verify user body=%s", body)
	}

	accessCookie := cookieFromResponse(resp, middleware.AccessCookieName)
	refreshCookie := cookieFromResponse(resp, middleware.RefreshCookieName)
	csrfCookie := cookieFromResponse(resp, middleware.CSRFCookieName)
	deviceCookie := cookieFromResponse(resp, middleware.DeviceCookieName)
	if accessCookie == nil || !accessCookie.HttpOnly || accessCookie.Path != "/" {
		t.Fatalf("access cookie not hardened: %+v", accessCookie)
	}
	if refreshCookie == nil || !refreshCookie.HttpOnly || refreshCookie.Path != "/api/auth" {
		t.Fatalf("refresh cookie not hardened: %+v", refreshCookie)
	}
	if csrfCookie == nil || csrfCookie.HttpOnly || csrfCookie.Path != "/" {
		t.Fatalf("csrf cookie mismatch: %+v", csrfCookie)
	}
	if deviceCookie == nil || !deviceCookie.HttpOnly || deviceCookie.Path != "/api/auth" {
		t.Fatalf("device cookie mismatch: %+v", deviceCookie)
	}
	rawRefresh := jar[middleware.RefreshCookieName]
	if rawRefresh == "" || jar[middleware.AccessCookieName] == "" || jar[middleware.CSRFCookieName] == "" {
		t.Fatalf("jar missing session cookies: %v", jar)
	}
	claims, err := middleware.ParseToken(jar[middleware.AccessCookieName], config.AppConfig.JWTSecret)
	if err != nil || claims.SessionID == "" || claims.Role != "user" {
		t.Fatalf("invalid participant access token: claims=%+v err=%v", claims, err)
	}

	var sessionID, refreshHash string
	var sessionExpires time.Time
	var revokedAt *time.Time
	if err := env.pool.QueryRow(ctx, `
		SELECT id::text, refresh_token_hash, expires_at, revoked_at
		FROM competition.participant_sessions
		WHERE participant_id = $1 AND revoked_at IS NULL
	`, participantID).Scan(&sessionID, &refreshHash, &sessionExpires, &revokedAt); err != nil {
		t.Fatalf("read session: %v", err)
	}
	if claims.SessionID != sessionID {
		t.Fatalf("access token sid=%q session=%q", claims.SessionID, sessionID)
	}
	if refreshHash == rawRefresh || refreshHash != HashRefreshToken(rawRefresh) {
		t.Fatalf("refresh token hash mismatch")
	}
	if sessionExpires.Sub(*env.now) < RefreshTokenTTL-2*time.Second || sessionExpires.Sub(*env.now) > RefreshTokenTTL+2*time.Second {
		t.Fatalf("unexpected session expiry %v now=%v", sessionExpires, *env.now)
	}
	var otpConsumed *time.Time
	var verifiedAt *time.Time
	var finalStatus string
	if err := env.pool.QueryRow(ctx, `
		SELECT pi.status, pi.email_verified_at,
		       (SELECT consumed_at FROM competition.participant_email_otps WHERE identity_id = pi.id ORDER BY created_at DESC LIMIT 1)
		FROM competition.participant_identities pi WHERE pi.id = $1
	`, identityID).Scan(&finalStatus, &verifiedAt, &otpConsumed); err != nil {
		t.Fatalf("read verified identity: %v", err)
	}
	if finalStatus != "active" || verifiedAt == nil || otpConsumed == nil {
		t.Fatalf("identity not verified: status=%q verified=%v consumed=%v", finalStatus, verifiedAt, otpConsumed)
	}

	// Authenticated /me works via cookies.
	status, body, _ = doAuthRequest(t, env.app, "GET", "/api/auth/me", "", jar, nil)
	if status != http.StatusOK {
		t.Fatalf("me: status=%d body=%s", status, body)
	}
	if user, ok := decodeBody(t, body)["user"].(map[string]any); !ok || user["username"] != username {
		t.Fatalf("unexpected me body=%s", body)
	}

	// Refresh requires CSRF; public GETs do not.
	env.advance(2 * time.Minute)
	status, body, _ = doAuthRequest(t, env.app, "POST", "/api/auth/refresh", "", jar, nil)
	if status != http.StatusForbidden {
		t.Fatalf("refresh without CSRF: status=%d body=%s", status, body)
	}
	status, body, _ = doAuthRequest(t, env.app, "POST", "/api/auth/refresh", "", jar, map[string]string{
		"X-XSRF-TOKEN": jar[middleware.CSRFCookieName],
	})
	if status != http.StatusOK {
		t.Fatalf("refresh with CSRF: status=%d body=%s", status, body)
	}
	var refreshedExpires time.Time
	if err := env.pool.QueryRow(ctx, `SELECT expires_at FROM competition.participant_sessions WHERE id = $1::uuid`, sessionID).Scan(&refreshedExpires); err != nil {
		t.Fatalf("read refreshed session: %v", err)
	}
	if !refreshedExpires.After(sessionExpires.Add(time.Minute)) {
		t.Fatalf("session expiry did not slide: old=%v new=%v", sessionExpires, refreshedExpires)
	}

	// List sessions, then log in from a second device and revoke sessions.
	status, body, _ = doAuthRequest(t, env.app, "GET", "/api/auth/sessions", "", jar, nil)
	if status != http.StatusOK {
		t.Fatalf("list sessions: status=%d body=%s", status, body)
	}
	var listed struct {
		Sessions []SessionInfo `json:"sessions"`
	}
	if err := json.Unmarshal([]byte(body), &listed); err != nil {
		t.Fatalf("decode sessions: %v", err)
	}
	if len(listed.Sessions) != 1 || listed.Sessions[0].ID != sessionID || !listed.Sessions[0].Current {
		t.Fatalf("unexpected sessions: %+v", listed.Sessions)
	}

	jar2 := cookieJar{}
	status, body, _ = doAuthRequest(t, env.app, "POST", "/api/auth/login",
		`{"login":"`+username+`","password":"`+password+`"}`, jar2, nil)
	if status != http.StatusOK {
		t.Fatalf("second device login: status=%d body=%s", status, body)
	}
	status, body, _ = doAuthRequest(t, env.app, "GET", "/api/auth/sessions", "", jar, nil)
	if status != http.StatusOK {
		t.Fatalf("list two sessions: status=%d body=%s", status, body)
	}
	if err := json.Unmarshal([]byte(body), &listed); err != nil {
		t.Fatalf("decode two sessions: %v", err)
	}
	if len(listed.Sessions) != 2 {
		t.Fatalf("expected 2 sessions, got %+v", listed.Sessions)
	}
	otherID := ""
	for _, s := range listed.Sessions {
		if !s.Current {
			otherID = s.ID
		}
	}
	if otherID == "" {
		t.Fatalf("missing other session: %+v", listed.Sessions)
	}
	status, body, _ = doAuthRequest(t, env.app, "DELETE", "/api/auth/sessions/"+otherID, "", jar, map[string]string{
		"X-XSRF-TOKEN": jar[middleware.CSRFCookieName],
	})
	if status != http.StatusOK {
		t.Fatalf("revoke other session: status=%d body=%s", status, body)
	}
	if decodeBody(t, body)["currentSessionRevoked"] != false {
		t.Fatalf("other session marked current: %s", body)
	}

	oldAccess := jar[middleware.AccessCookieName]
	status, body, _ = doAuthRequest(t, env.app, "DELETE", "/api/auth/sessions/"+sessionID, "", jar, map[string]string{
		"X-XSRF-TOKEN": jar[middleware.CSRFCookieName],
	})
	if status != http.StatusOK || decodeBody(t, body)["currentSessionRevoked"] != true {
		t.Fatalf("revoke current session: status=%d body=%s", status, body)
	}
	if _, ok := jar[middleware.AccessCookieName]; ok {
		t.Fatalf("access cookie should be cleared")
	}
	if _, ok := jar[middleware.RefreshCookieName]; ok {
		t.Fatalf("refresh cookie should be cleared")
	}
	if _, ok := jar[middleware.DeviceCookieName]; !ok {
		t.Fatalf("device cookie should be preserved")
	}
	status, body, _ = doAuthRequest(t, env.app, "GET", "/api/auth/me", "", cookieJar{}, map[string]string{
		"Authorization": "Bearer " + oldAccess,
	})
	if status != http.StatusUnauthorized {
		t.Fatalf("revoked access token accepted: status=%d body=%s", status, body)
	}
}

func TestParticipantLogoutRevokesSessionAndPreservesDevice(t *testing.T) {
	env := setupAuthTest(t)
	email := "logout-" + uuid.NewString() + "@example.test"
	username := "u_" + strings.ReplaceAll(uuid.NewString(), "-", "")[:12]
	password := "Password123!"
	cleanupAuthEmail(t, env.pool, email)
	jar := cookieJar{}
	registerAndVerify(t, env, jar, email, username, password)
	rawRefresh := jar[middleware.RefreshCookieName]
	csrf := jar[middleware.CSRFCookieName]

	status, body, _ := doAuthRequest(t, env.app, "POST", "/api/auth/logout", "", jar, nil)
	if status != http.StatusForbidden {
		t.Fatalf("logout without CSRF: status=%d body=%s", status, body)
	}

	status, body, _ = doAuthRequest(t, env.app, "POST", "/api/auth/logout", "", jar, map[string]string{
		"X-XSRF-TOKEN": csrf,
	})
	if status != http.StatusOK {
		t.Fatalf("logout: status=%d body=%s", status, body)
	}
	if _, ok := jar[middleware.AccessCookieName]; ok {
		t.Fatalf("access cookie should be cleared on logout")
	}
	if _, ok := jar[middleware.RefreshCookieName]; ok {
		t.Fatalf("refresh cookie should be cleared on logout")
	}
	if _, ok := jar[middleware.CSRFCookieName]; ok {
		t.Fatalf("csrf cookie should be cleared on logout")
	}
	if _, ok := jar[middleware.DeviceCookieName]; !ok {
		t.Fatalf("device cookie should survive logout")
	}

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	var revokedAt *time.Time
	if err := env.pool.QueryRow(ctx, `
		SELECT s.revoked_at
		FROM competition.participant_sessions s
		JOIN competition.participant_identities pi ON pi.id = s.identity_id
		WHERE pi.email = $1
		ORDER BY s.created_at DESC LIMIT 1
	`, email).Scan(&revokedAt); err != nil {
		t.Fatalf("read logout session: %v", err)
	}
	if revokedAt == nil {
		t.Fatalf("logout did not revoke session")
	}

	savedJar := cookieJar{
		middleware.RefreshCookieName: rawRefresh,
		middleware.CSRFCookieName:    csrf,
	}
	status, body, _ = doAuthRequest(t, env.app, "POST", "/api/auth/refresh", "", savedJar, map[string]string{
		"X-XSRF-TOKEN": csrf,
	})
	if status != http.StatusUnauthorized {
		t.Fatalf("refresh after logout: status=%d body=%s", status, body)
	}
}

func TestOAuthOnboardingRefreshPreservesCSRF(t *testing.T) {
	env := setupAuthTest(t)
	email := "oauth-csrf-" + uuid.NewString() + "@example.test"
	cleanupAuthEmail(t, env.pool, email)
	profile := &OAuthProfile{
		Provider:       "google",
		ProviderUserID: "google-" + uuid.NewString(),
		Email:          email,
		EmailVerified:  true,
	}
	env.handler.OAuthProviders = map[string]OAuthProvider{
		"google": &fakeOAuthProvider{name: "google", profile: profile},
	}
	jar := cookieJar{}

	status, body, _ := doAuthRequest(t, env.app, "GET", "/api/auth/oauth/google", "", jar, nil)
	if status != http.StatusFound {
		t.Fatalf("oauth start: status=%d body=%s", status, body)
	}
	state := jar[oauthStateCookieName]
	status, body, _ = doAuthRequest(t, env.app, "GET", "/api/auth/oauth/google/callback?code=onboarding&state="+state, "", jar, nil)
	if status != http.StatusFound {
		t.Fatalf("oauth callback: status=%d body=%s", status, body)
	}
	csrf := jar[middleware.CSRFCookieName]
	if csrf == "" {
		t.Fatalf("oauth callback did not preserve CSRF cookie")
	}
	if _, ok := jar[middleware.AccessCookieName]; ok {
		t.Fatalf("onboarding user should not have an access cookie")
	}
	if _, ok := jar[middleware.RefreshCookieName]; ok {
		t.Fatalf("onboarding user should not have a refresh cookie")
	}

	status, body, _ = doAuthRequest(t, env.app, "POST", "/api/auth/refresh", "", jar, map[string]string{
		"X-XSRF-TOKEN": csrf,
	})
	if status != http.StatusUnauthorized {
		t.Fatalf("refresh without refresh cookie: status=%d body=%s", status, body)
	}
	if jar[middleware.CSRFCookieName] != csrf {
		t.Fatalf("refresh without refresh cookie cleared CSRF cookie")
	}

	invalidJar := cookieJar{
		middleware.AccessCookieName:  "stale-access-token",
		middleware.RefreshCookieName: "invalid-refresh-token",
		middleware.CSRFCookieName:    csrf,
	}
	status, body, _ = doAuthRequest(t, env.app, "POST", "/api/auth/refresh", "", invalidJar, map[string]string{
		"X-XSRF-TOKEN": csrf,
	})
	if status != http.StatusUnauthorized {
		t.Fatalf("refresh with invalid cookie: status=%d body=%s", status, body)
	}
	if invalidJar[middleware.CSRFCookieName] != csrf {
		t.Fatalf("invalid refresh cleared CSRF cookie")
	}
	if _, ok := invalidJar[middleware.AccessCookieName]; ok {
		t.Fatalf("invalid refresh did not clear access cookie")
	}
	if _, ok := invalidJar[middleware.RefreshCookieName]; ok {
		t.Fatalf("invalid refresh did not clear refresh cookie")
	}

	username := "oauth_" + strings.ReplaceAll(uuid.NewString(), "-", "")[:10]
	status, body, _ = doAuthRequest(t, env.app, "POST", "/api/auth/oauth/complete",
		`{"username":"`+username+`"}`, jar, map[string]string{
			"X-XSRF-TOKEN": csrf,
		})
	if status != http.StatusOK {
		t.Fatalf("oauth complete after refresh: status=%d body=%s", status, body)
	}
	if jar[middleware.AccessCookieName] == "" || jar[middleware.RefreshCookieName] == "" {
		t.Fatalf("oauth complete did not issue session cookies")
	}
}

func TestParticipantOAuthOnboardingAndReturningLogin(t *testing.T) {
	env := setupAuthTest(t)
	email := "oauth-" + uuid.NewString() + "@example.test"
	cleanupAuthEmail(t, env.pool, email)
	profile := &OAuthProfile{
		Provider:       "google",
		ProviderUserID: "google-" + uuid.NewString(),
		Email:          email,
		Name:           "OAuth Tester",
		AvatarURL:      "https://images.example.test/avatar.png",
		EmailVerified:  true,
	}
	provider := &fakeOAuthProvider{name: "google", profile: profile}
	env.handler.OAuthProviders = map[string]OAuthProvider{"google": provider}
	jar := cookieJar{}

	status, body, resp := doAuthRequest(t, env.app, "GET", "/api/auth/oauth/google?returnTo=/events/42", "", jar, nil)
	if status != http.StatusFound {
		t.Fatalf("oauth start: status=%d body=%s", status, body)
	}
	if !strings.Contains(resp.Header.Get("Location"), "provider.test/authorize") {
		t.Fatalf("unexpected authorize redirect: %q", resp.Header.Get("Location"))
	}
	state := jar[oauthStateCookieName]
	if !strings.HasPrefix(state, "google.") || jar[oauthReturnToCookieName] != "/events/42" {
		t.Fatalf("oauth state cookies missing: %v", jar)
	}
	if _, ok := jar[middleware.CSRFCookieName]; !ok {
		t.Fatalf("oauth start did not set CSRF cookie")
	}
	if provider.lastRedirectURI != "http://frontend.test/api/auth/oauth/google/callback" {
		t.Fatalf("unexpected oauth callback uri: %q", provider.lastRedirectURI)
	}

	status, body, resp = doAuthRequest(t, env.app, "GET", "/api/auth/oauth/google/callback?code=abc123&state="+state, "", jar, nil)
	if status != http.StatusFound {
		t.Fatalf("oauth callback: status=%d body=%s", status, body)
	}
	location := resp.Header.Get("Location")
	if !strings.Contains(location, "http://frontend.test/login?") ||
		!strings.Contains(location, "oauth=onboarding") ||
		!strings.Contains(location, "returnTo=%2Fevents%2F42") {
		t.Fatalf("unexpected onboarding redirect: %q", location)
	}
	if provider.exchangeCalls != 1 || provider.lastCode != "abc123" {
		t.Fatalf("oauth exchange not called correctly: calls=%d code=%q", provider.exchangeCalls, provider.lastCode)
	}
	if _, ok := jar[oauthStateCookieName]; ok {
		t.Fatalf("oauth state cookie should be cleared")
	}
	if _, ok := jar[oauthReturnToCookieName]; ok {
		t.Fatalf("oauth returnTo cookie should be cleared")
	}
	if _, ok := jar[oauthTicketCookieName]; !ok {
		t.Fatalf("oauth ticket cookie missing")
	}
	if _, ok := jar[middleware.AccessCookieName]; ok {
		t.Fatalf("new onboarding user should not have a session yet")
	}

	status, body, _ = doAuthRequest(t, env.app, "GET", "/api/auth/oauth/pending", "", jar, nil)
	if status != http.StatusOK {
		t.Fatalf("oauth pending: status=%d body=%s", status, body)
	}
	pending := decodeBody(t, body)
	if pending["email"] != email || pending["provider"] != "google" || pending["avatarUrl"] != profile.AvatarURL {
		t.Fatalf("unexpected pending body=%s", body)
	}

	username := "oauth_" + strings.ReplaceAll(uuid.NewString(), "-", "")[:10]
	status, body, _ = doAuthRequest(t, env.app, "POST", "/api/auth/oauth/complete",
		`{"username":"`+username+`"}`, jar, nil)
	if status != http.StatusForbidden {
		t.Fatalf("oauth complete without CSRF: status=%d body=%s", status, body)
	}
	status, body, resp = doAuthRequest(t, env.app, "POST", "/api/auth/oauth/complete",
		`{"username":"`+username+`"}`, jar, map[string]string{
			"X-XSRF-TOKEN": jar[middleware.CSRFCookieName],
		})
	if status != http.StatusOK {
		t.Fatalf("oauth complete: status=%d body=%s", status, body)
	}
	if _, ok := jar[oauthTicketCookieName]; ok {
		t.Fatalf("oauth ticket cookie should be cleared after complete")
	}
	if jar[middleware.AccessCookieName] == "" || jar[middleware.RefreshCookieName] == "" {
		t.Fatalf("oauth complete did not issue session cookies")
	}
	if cookieFromResponse(resp, middleware.AccessCookieName) == nil || !cookieFromResponse(resp, middleware.AccessCookieName).HttpOnly {
		t.Fatalf("oauth access cookie not HttpOnly")
	}

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	var participantID, identityType, identityStatus, storedUsername, storedEmail, avatarURL string
	var passwordHash *string
	var verifiedAt *time.Time
	if err := env.pool.QueryRow(ctx, `
		SELECT p.id::text, pi.identity_type, pi.status, pi.username, pi.email::text, pi.password_hash,
		       pi.email_verified_at, COALESCE(p.profile_image_url, '')
		FROM competition.participant_oauth_identities o
		JOIN competition.participant_identities pi ON pi.id = o.identity_id
		JOIN competition.participants p ON p.id = o.participant_id
		WHERE o.provider = 'google' AND o.provider_user_id = $1
	`, profile.ProviderUserID).Scan(&participantID, &identityType, &identityStatus, &storedUsername, &storedEmail,
		&passwordHash, &verifiedAt, &avatarURL); err != nil {
		t.Fatalf("read oauth identity: %v", err)
	}
	if identityType != "exoquest" || identityStatus != "active" || storedUsername != username ||
		storedEmail != email || passwordHash != nil || verifiedAt == nil || avatarURL != profile.AvatarURL {
		t.Fatalf("unexpected oauth identity: type=%q status=%q username=%q email=%q pass=%v verified=%v avatar=%q",
			identityType, identityStatus, storedUsername, storedEmail, passwordHash, verifiedAt, avatarURL)
	}

	// Returning OAuth user logs in directly and is sent to returnTo without onboarding.
	jarBack := cookieJar{}
	status, _, _ = doAuthRequest(t, env.app, "GET", "/api/auth/oauth/google?returnTo=/events/42", "", jarBack, nil)
	if status != http.StatusFound {
		t.Fatalf("returning oauth start: status=%d", status)
	}
	stateBack := jarBack[oauthStateCookieName]
	status, body, resp = doAuthRequest(t, env.app, "GET", "/api/auth/oauth/google/callback?code=xyz&state="+stateBack, "", jarBack, nil)
	if status != http.StatusFound {
		t.Fatalf("returning oauth callback: status=%d body=%s", status, body)
	}
	if resp.Header.Get("Location") != "http://frontend.test/events/42" {
		t.Fatalf("unexpected returning oauth redirect: %q", resp.Header.Get("Location"))
	}
	if _, ok := jarBack[oauthTicketCookieName]; ok {
		t.Fatalf("returning oauth user should not receive onboarding ticket")
	}
	if jarBack[middleware.AccessCookieName] == "" || jarBack[middleware.RefreshCookieName] == "" {
		t.Fatalf("returning oauth login did not issue session")
	}
	status, body, _ = doAuthRequest(t, env.app, "GET", "/api/auth/me", "", jarBack, nil)
	if status != http.StatusOK {
		t.Fatalf("returning oauth me: status=%d body=%s", status, body)
	}
	if user, ok := decodeBody(t, body)["user"].(map[string]any); !ok || user["id"] != participantID {
		t.Fatalf("unexpected returning oauth user body=%s", body)
	}
}

func TestParticipantOAuthAutoLinksAndActivatesPendingEmail(t *testing.T) {
	env := setupAuthTest(t)
	email := "oauth-link-" + uuid.NewString() + "@example.test"
	username := "p_" + strings.ReplaceAll(uuid.NewString(), "-", "")[:12]
	password := "Password123!"
	cleanupAuthEmail(t, env.pool, email)
	jar := cookieJar{}

	status, body, _ := doAuthRequest(t, env.app, "POST", "/api/auth/register",
		`{"username":"`+username+`","email":"`+email+`","password":"`+password+`"}`, jar, nil)
	if status != http.StatusCreated {
		t.Fatalf("register pending: status=%d body=%s", status, body)
	}
	profile := &OAuthProfile{
		Provider:       "github",
		ProviderUserID: "github-" + uuid.NewString(),
		Email:          email,
		AvatarURL:      "https://images.example.test/github.png",
		EmailVerified:  true,
	}
	provider := &fakeOAuthProvider{name: "github", profile: profile}
	env.handler.OAuthProviders = map[string]OAuthProvider{"github": provider}

	oauthJar := cookieJar{}
	status, _, _ = doAuthRequest(t, env.app, "GET", "/api/auth/oauth/github?returnTo=/events", "", oauthJar, nil)
	if status != http.StatusFound {
		t.Fatalf("oauth start: status=%d", status)
	}
	state := oauthJar[oauthStateCookieName]
	status, body, resp := doAuthRequest(t, env.app, "GET", "/api/auth/oauth/github/callback?code=link&state="+state, "", oauthJar, nil)
	if status != http.StatusFound {
		t.Fatalf("oauth callback: status=%d body=%s", status, body)
	}
	if resp.Header.Get("Location") != "http://frontend.test/events" {
		t.Fatalf("unexpected linked redirect: %q", resp.Header.Get("Location"))
	}
	if _, ok := oauthJar[oauthTicketCookieName]; ok {
		t.Fatalf("linked existing email should not receive onboarding ticket")
	}
	if oauthJar[middleware.AccessCookieName] == "" || oauthJar[middleware.RefreshCookieName] == "" {
		t.Fatalf("linked oauth login did not issue session")
	}

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	var identityStatus, storedUsername, identityType string
	var verifiedAt *time.Time
	var passwordHash *string
	var participantCount int
	if err := env.pool.QueryRow(ctx, `
		SELECT pi.status, pi.username, pi.identity_type, pi.email_verified_at, pi.password_hash,
		       (SELECT COUNT(*) FROM competition.participants p2
		        JOIN competition.participant_identities pi2 ON pi2.participant_id = p2.id
		        WHERE pi2.email = $1)
		FROM competition.participant_identities pi
		WHERE pi.email = $1
	`, email).Scan(&identityStatus, &storedUsername, &identityType, &verifiedAt, &passwordHash, &participantCount); err != nil {
		t.Fatalf("read linked identity: %v", err)
	}
	if identityStatus != "active" || verifiedAt == nil || identityType != "standalone" ||
		storedUsername != username || passwordHash == nil || participantCount != 1 {
		t.Fatalf("pending identity not linked correctly: status=%q verified=%v type=%q username=%q pass=%v count=%d",
			identityStatus, verifiedAt, identityType, storedUsername, passwordHash, participantCount)
	}
	var oauthLinks int
	if err := env.pool.QueryRow(ctx, `
		SELECT COUNT(*) FROM competition.participant_oauth_identities
		WHERE provider = 'github' AND provider_user_id = $1
	`, profile.ProviderUserID).Scan(&oauthLinks); err != nil {
		t.Fatalf("count oauth links: %v", err)
	}
	if oauthLinks != 1 {
		t.Fatalf("expected oauth link, got %d", oauthLinks)
	}
}

func TestParticipantOAuthCallbackRejectsBadStateAndUnverifiedEmail(t *testing.T) {
	env := setupAuthTest(t)
	email := "oauth-bad-" + uuid.NewString() + "@example.test"
	cleanupAuthEmail(t, env.pool, email)
	profile := &OAuthProfile{
		Provider:       "google",
		ProviderUserID: "google-" + uuid.NewString(),
		Email:          email,
		EmailVerified:  false,
	}
	provider := &fakeOAuthProvider{name: "google", profile: profile}
	env.handler.OAuthProviders = map[string]OAuthProvider{"google": provider}

	jar := cookieJar{}
	status, _, _ := doAuthRequest(t, env.app, "GET", "/api/auth/oauth/google", "", jar, nil)
	if status != http.StatusFound {
		t.Fatalf("oauth start: status=%d", status)
	}
	status, body, resp := doAuthRequest(t, env.app, "GET", "/api/auth/oauth/google/callback?code=abc&state=google.wrong", "", jar, nil)
	if status != http.StatusFound {
		t.Fatalf("bad state callback: status=%d body=%s", status, body)
	}
	if !strings.Contains(resp.Header.Get("Location"), "oauth=error") || !strings.Contains(resp.Header.Get("Location"), "reason=state") {
		t.Fatalf("unexpected bad state redirect: %q", resp.Header.Get("Location"))
	}
	if provider.exchangeCalls != 0 {
		t.Fatalf("bad state must not call provider exchange")
	}

	jar2 := cookieJar{}
	status, _, _ = doAuthRequest(t, env.app, "GET", "/api/auth/oauth/google", "", jar2, nil)
	if status != http.StatusFound {
		t.Fatalf("oauth start 2: status=%d", status)
	}
	state := jar2[oauthStateCookieName]
	status, body, resp = doAuthRequest(t, env.app, "GET", "/api/auth/oauth/google/callback?code=abc&state="+state, "", jar2, nil)
	if status != http.StatusFound {
		t.Fatalf("unverified callback: status=%d body=%s", status, body)
	}
	if !strings.Contains(resp.Header.Get("Location"), "oauth=error") || !strings.Contains(resp.Header.Get("Location"), "reason=email_unverified") {
		t.Fatalf("unexpected unverified redirect: %q", resp.Header.Get("Location"))
	}
	if _, ok := jar2[oauthTicketCookieName]; ok {
		t.Fatalf("unverified user must not receive onboarding ticket")
	}
	if _, ok := jar2[middleware.AccessCookieName]; ok {
		t.Fatalf("unverified user must not receive session")
	}

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	var count int
	if err := env.pool.QueryRow(ctx, `SELECT COUNT(*) FROM competition.participant_identities WHERE email = $1`, email).Scan(&count); err != nil {
		t.Fatalf("count identities: %v", err)
	}
	if count != 0 {
		t.Fatalf("unverified oauth created an identity")
	}
}

func TestParticipantOAuthDuplicateUsernameRetry(t *testing.T) {
	env := setupAuthTest(t)
	takenUsername := "t_" + strings.ReplaceAll(uuid.NewString(), "-", "")[:10]
	takenEmail := "taken-" + uuid.NewString() + "@example.test"
	password := "Password123!"
	cleanupAuthEmail(t, env.pool, takenEmail)
	takenJar := cookieJar{}
	registerAndVerify(t, env, takenJar, takenEmail, takenUsername, password)

	email := "oauth-dup-" + uuid.NewString() + "@example.test"
	cleanupAuthEmail(t, env.pool, email)
	profile := &OAuthProfile{
		Provider:       "google",
		ProviderUserID: "google-" + uuid.NewString(),
		Email:          email,
		EmailVerified:  true,
	}
	provider := &fakeOAuthProvider{name: "google", profile: profile}
	env.handler.OAuthProviders = map[string]OAuthProvider{"google": provider}
	jar := cookieJar{}
	status, body, _ := doAuthRequest(t, env.app, "GET", "/api/auth/oauth/google", "", jar, nil)
	if status != http.StatusFound {
		t.Fatalf("oauth start: status=%d body=%s", status, body)
	}
	state := jar[oauthStateCookieName]
	status, body, _ = doAuthRequest(t, env.app, "GET", "/api/auth/oauth/google/callback?code=dup&state="+state, "", jar, nil)
	if status != http.StatusFound {
		t.Fatalf("oauth callback: status=%d body=%s", status, body)
	}
	csrf := jar[middleware.CSRFCookieName]
	status, body, _ = doAuthRequest(t, env.app, "POST", "/api/auth/oauth/complete",
		`{"username":"`+takenUsername+`"}`, jar, map[string]string{"X-XSRF-TOKEN": csrf})
	if status != http.StatusConflict {
		t.Fatalf("duplicate username complete: status=%d body=%s", status, body)
	}
	if _, ok := jar[oauthTicketCookieName]; !ok {
		t.Fatalf("ticket should remain after username conflict")
	}
	freshUsername := "fresh_" + strings.ReplaceAll(uuid.NewString(), "-", "")[:9]
	status, body, _ = doAuthRequest(t, env.app, "POST", "/api/auth/oauth/complete",
		`{"username":"`+freshUsername+`"}`, jar, map[string]string{"X-XSRF-TOKEN": csrf})
	if status != http.StatusOK {
		t.Fatalf("retry complete: status=%d body=%s", status, body)
	}
}
