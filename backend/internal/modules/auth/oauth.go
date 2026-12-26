package auth

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"

	"github.com/ExoQuest/exoquest-competition-backend-go/internal/config"
	"github.com/gofiber/fiber/v2"
	"github.com/golang-jwt/jwt/v5"
)

const (
	oauthStateCookieName    = "exq_comp_oauth_state"
	oauthReturnToCookieName = "exq_comp_oauth_return_to"
	oauthTicketCookieName   = "exq_comp_oauth_ticket"
	oauthMaxResponseBytes   = 1 << 20
)

type OAuthProfile struct {
	Provider       string
	ProviderUserID string
	Email          string
	Name           string
	AvatarURL      string
	EmailVerified  bool
}

type OAuthProvider interface {
	Name() string
	Configured() bool
	AuthorizeURL(state, redirectURI string) string
	Exchange(ctx context.Context, code, redirectURI string) (*OAuthProfile, error)
}

type GoogleOAuthProvider struct {
	ClientID         string
	ClientSecret     string
	HTTPClient       *http.Client
	AuthEndpoint     string
	TokenEndpoint    string
	UserInfoEndpoint string
}

func NewGoogleOAuthProvider(clientID, clientSecret string) *GoogleOAuthProvider {
	return &GoogleOAuthProvider{
		ClientID:         clientID,
		ClientSecret:     clientSecret,
		AuthEndpoint:     "https://accounts.google.com/o/oauth2/v2/auth",
		TokenEndpoint:    "https://oauth2.googleapis.com/token",
		UserInfoEndpoint: "https://www.googleapis.com/oauth2/v3/userinfo",
	}
}

func (p *GoogleOAuthProvider) Name() string { return "google" }

func (p *GoogleOAuthProvider) Configured() bool {
	return strings.TrimSpace(p.ClientID) != "" && strings.TrimSpace(p.ClientSecret) != ""
}

func (p *GoogleOAuthProvider) AuthorizeURL(state, redirectURI string) string {
	q := url.Values{}
	q.Set("client_id", p.ClientID)
	q.Set("redirect_uri", redirectURI)
	q.Set("response_type", "code")
	q.Set("scope", "openid email profile")
	q.Set("state", state)
	q.Set("access_type", "online")
	q.Set("prompt", "select_account")
	return p.AuthEndpoint + "?" + q.Encode()
}

func (p *GoogleOAuthProvider) Exchange(ctx context.Context, code, redirectURI string) (*OAuthProfile, error) {
	form := url.Values{}
	form.Set("code", code)
	form.Set("client_id", p.ClientID)
	form.Set("client_secret", p.ClientSecret)
	form.Set("redirect_uri", redirectURI)
	form.Set("grant_type", "authorization_code")

	var tokenResp struct {
		AccessToken string `json:"access_token"`
		TokenType   string `json:"token_type"`
		Error       string `json:"error"`
	}
	if err := requestJSON(ctx, p.HTTPClient, http.MethodPost, p.TokenEndpoint,
		strings.NewReader(form.Encode()),
		map[string]string{"Content-Type": "application/x-www-form-urlencoded", "Accept": "application/json"},
		&tokenResp); err != nil {
		return nil, fmt.Errorf("%w: %v", ErrOAuthExchange, err)
	}
	if tokenResp.AccessToken == "" {
		if tokenResp.Error != "" {
			return nil, fmt.Errorf("%w: %s", ErrOAuthExchange, tokenResp.Error)
		}
		return nil, fmt.Errorf("%w: missing access token", ErrOAuthExchange)
	}

	var info struct {
		Sub           string `json:"sub"`
		Email         string `json:"email"`
		EmailVerified bool   `json:"email_verified"`
		Name          string `json:"name"`
		Picture       string `json:"picture"`
	}
	if err := requestJSON(ctx, p.HTTPClient, http.MethodGet, p.UserInfoEndpoint, nil,
		map[string]string{"Authorization": "Bearer " + tokenResp.AccessToken, "Accept": "application/json"},
		&info); err != nil {
		return nil, fmt.Errorf("%w: %v", ErrOAuthExchange, err)
	}
	if strings.TrimSpace(info.Sub) == "" || strings.TrimSpace(info.Email) == "" {
		return nil, fmt.Errorf("%w: provider returned incomplete profile", ErrOAuthExchange)
	}
	return &OAuthProfile{
		Provider:       "google",
		ProviderUserID: strings.TrimSpace(info.Sub),
		Email:          strings.ToLower(strings.TrimSpace(info.Email)),
		Name:           strings.TrimSpace(info.Name),
		AvatarURL:      strings.TrimSpace(info.Picture),
		EmailVerified:  info.EmailVerified,
	}, nil
}

type GitHubOAuthProvider struct {
	ClientID       string
	ClientSecret   string
	HTTPClient     *http.Client
	AuthEndpoint   string
	TokenEndpoint  string
	UserEndpoint   string
	EmailsEndpoint string
}

func NewGitHubOAuthProvider(clientID, clientSecret string) *GitHubOAuthProvider {
	return &GitHubOAuthProvider{
		ClientID:       clientID,
		ClientSecret:   clientSecret,
		AuthEndpoint:   "https://github.com/login/oauth/authorize",
		TokenEndpoint:  "https://github.com/login/oauth/access_token",
		UserEndpoint:   "https://api.github.com/user",
		EmailsEndpoint: "https://api.github.com/user/emails",
	}
}

func (p *GitHubOAuthProvider) Name() string { return "github" }

func (p *GitHubOAuthProvider) Configured() bool {
	return strings.TrimSpace(p.ClientID) != "" && strings.TrimSpace(p.ClientSecret) != ""
}

func (p *GitHubOAuthProvider) AuthorizeURL(state, redirectURI string) string {
	q := url.Values{}
	q.Set("client_id", p.ClientID)
	q.Set("redirect_uri", redirectURI)
	q.Set("scope", "read:user user:email")
	q.Set("state", state)
	return p.AuthEndpoint + "?" + q.Encode()
}

func (p *GitHubOAuthProvider) Exchange(ctx context.Context, code, redirectURI string) (*OAuthProfile, error) {
	form := url.Values{}
	form.Set("code", code)
	form.Set("client_id", p.ClientID)
	form.Set("client_secret", p.ClientSecret)
	form.Set("redirect_uri", redirectURI)

	var tokenResp struct {
		AccessToken string `json:"access_token"`
		TokenType   string `json:"token_type"`
		Error       string `json:"error"`
		ErrorDesc   string `json:"error_description"`
	}
	if err := requestJSON(ctx, p.HTTPClient, http.MethodPost, p.TokenEndpoint,
		strings.NewReader(form.Encode()),
		map[string]string{"Content-Type": "application/x-www-form-urlencoded", "Accept": "application/json"},
		&tokenResp); err != nil {
		return nil, fmt.Errorf("%w: %v", ErrOAuthExchange, err)
	}
	if tokenResp.AccessToken == "" {
		if tokenResp.Error != "" {
			return nil, fmt.Errorf("%w: %s", ErrOAuthExchange, tokenResp.Error)
		}
		return nil, fmt.Errorf("%w: missing access token", ErrOAuthExchange)
	}

	headers := map[string]string{
		"Authorization":        "Bearer " + tokenResp.AccessToken,
		"Accept":               "application/vnd.github+json",
		"X-GitHub-Api-Version": "2022-11-28",
		"User-Agent":           "ExoQuest-Competition",
	}
	var user struct {
		ID        int64  `json:"id"`
		Login     string `json:"login"`
		Name      string `json:"name"`
		Email     string `json:"email"`
		AvatarURL string `json:"avatar_url"`
	}
	if err := requestJSON(ctx, p.HTTPClient, http.MethodGet, p.UserEndpoint, nil, headers, &user); err != nil {
		return nil, fmt.Errorf("%w: %v", ErrOAuthExchange, err)
	}
	if user.ID == 0 {
		return nil, fmt.Errorf("%w: provider returned incomplete profile", ErrOAuthExchange)
	}

	email := strings.ToLower(strings.TrimSpace(user.Email))
	var emails []struct {
		Email    string `json:"email"`
		Primary  bool   `json:"primary"`
		Verified bool   `json:"verified"`
	}
	if err := requestJSON(ctx, p.HTTPClient, http.MethodGet, p.EmailsEndpoint, nil, headers, &emails); err == nil {
		verifiedPrimary := ""
		verifiedAny := ""
		for _, item := range emails {
			if !item.Verified {
				continue
			}
			address := strings.ToLower(strings.TrimSpace(item.Email))
			if address == "" {
				continue
			}
			if verifiedAny == "" {
				verifiedAny = address
			}
			if item.Primary {
				verifiedPrimary = address
				break
			}
		}
		if verifiedPrimary != "" {
			email = verifiedPrimary
		} else if verifiedAny != "" {
			email = verifiedAny
		} else {
			email = ""
		}
	} else {
		email = ""
	}
	if email == "" {
		return nil, ErrOAuthEmailUnverified
	}

	name := strings.TrimSpace(user.Name)
	if name == "" {
		name = user.Login
	}
	return &OAuthProfile{
		Provider:       "github",
		ProviderUserID: strconv.FormatInt(user.ID, 10),
		Email:          email,
		Name:           name,
		AvatarURL:      strings.TrimSpace(user.AvatarURL),
		EmailVerified:  true,
	}, nil
}

func requestJSON(ctx context.Context, client *http.Client, method, endpoint string, body io.Reader, headers map[string]string, out any) error {
	if client == nil {
		client = &http.Client{Timeout: 10 * time.Second}
	}
	req, err := http.NewRequestWithContext(ctx, method, endpoint, body)
	if err != nil {
		return err
	}
	for key, value := range headers {
		req.Header.Set(key, value)
	}
	resp, err := client.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	limited := io.LimitReader(resp.Body, oauthMaxResponseBytes)
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		_, _ = io.Copy(io.Discard, limited)
		return fmt.Errorf("provider returned HTTP %d", resp.StatusCode)
	}
	decoder := json.NewDecoder(limited)
	if err := decoder.Decode(out); err != nil {
		return err
	}
	return nil
}

func safeReturnTo(raw string) string {
	raw = strings.TrimSpace(raw)
	if raw == "" || !strings.HasPrefix(raw, "/") || strings.HasPrefix(raw, "//") ||
		strings.ContainsAny(raw, "\\\r\n\t") {
		return "/competitions"
	}
	return raw
}

type oauthTicketClaims struct {
	Provider       string `json:"provider"`
	ProviderUserID string `json:"providerUserId"`
	Email          string `json:"email"`
	AvatarURL      string `json:"avatarUrl,omitempty"`
	jwt.RegisteredClaims
}

func (h *Handler) signOAuthTicket(profile *OAuthProfile, now time.Time) (string, error) {
	secret := ""
	if config.AppConfig != nil {
		secret = config.AppConfig.JWTSecret
	}
	if secret == "" {
		return "", errors.New("jwt secret is not configured")
	}
	claims := oauthTicketClaims{
		Provider:       profile.Provider,
		ProviderUserID: profile.ProviderUserID,
		Email:          profile.Email,
		AvatarURL:      profile.AvatarURL,
		RegisteredClaims: jwt.RegisteredClaims{
			Subject:   "oauth_onboarding",
			ExpiresAt: jwt.NewNumericDate(now.Add(OAuthTicketTTL)),
			IssuedAt:  jwt.NewNumericDate(now),
		},
	}
	token := jwt.NewWithClaims(jwt.SigningMethodHS256, claims)
	return token.SignedString([]byte(secret))
}

func (h *Handler) parseOAuthTicket(raw string, now time.Time) (*oauthTicketClaims, error) {
	secret := ""
	if config.AppConfig != nil {
		secret = config.AppConfig.JWTSecret
	}
	if secret == "" || strings.TrimSpace(raw) == "" {
		return nil, errors.New("invalid oauth ticket")
	}
	claims := &oauthTicketClaims{}
	token, err := jwt.ParseWithClaims(raw, claims, func(t *jwt.Token) (interface{}, error) {
		return []byte(secret), nil
	}, jwt.WithValidMethods([]string{jwt.SigningMethodHS256.Alg()}), jwt.WithTimeFunc(func() time.Time { return now }))
	if err != nil || !token.Valid || claims.Subject != "oauth_onboarding" {
		return nil, errors.New("invalid oauth ticket")
	}
	if claims.Provider == "" || claims.ProviderUserID == "" || claims.Email == "" {
		return nil, errors.New("invalid oauth ticket")
	}
	return claims, nil
}

func (h *Handler) setOAuthStateCookies(c *fiber.Ctx, state, returnTo string) {
	expires := h.now().Add(OAuthStateTTL)
	h.setCookie(c, &fiber.Cookie{
		Name:     oauthStateCookieName,
		Value:    state,
		Expires:  expires,
		MaxAge:   int(OAuthStateTTL.Seconds()),
		HTTPOnly: true,
		Secure:   h.secureCookies(),
		SameSite: "Lax",
		Path:     "/api/auth",
	})
	h.setCookie(c, &fiber.Cookie{
		Name:     oauthReturnToCookieName,
		Value:    safeReturnTo(returnTo),
		Expires:  expires,
		MaxAge:   int(OAuthStateTTL.Seconds()),
		HTTPOnly: true,
		Secure:   h.secureCookies(),
		SameSite: "Lax",
		Path:     "/api/auth",
	})
}

func (h *Handler) clearOAuthStateCookies(c *fiber.Ctx) {
	h.clearCookie(c, oauthStateCookieName, "/api/auth", true)
	h.clearCookie(c, oauthReturnToCookieName, "/api/auth", true)
}

func (h *Handler) setOAuthTicketCookie(c *fiber.Ctx, ticket string) {
	h.setCookie(c, &fiber.Cookie{
		Name:     oauthTicketCookieName,
		Value:    ticket,
		Expires:  h.now().Add(OAuthTicketTTL),
		MaxAge:   int(OAuthTicketTTL.Seconds()),
		HTTPOnly: true,
		Secure:   h.secureCookies(),
		SameSite: "Lax",
		Path:     "/api/auth",
	})
}

func (h *Handler) clearOAuthTicketCookie(c *fiber.Ctx) {
	h.clearCookie(c, oauthTicketCookieName, "/api/auth", true)
}
