package auth

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"net/url"
	"testing"
)

func TestGoogleOAuthProviderAuthorizeAndExchange(t *testing.T) {
	mux := http.NewServeMux()
	mux.HandleFunc("/token", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			t.Errorf("google token method=%q", r.Method)
		}
		if err := r.ParseForm(); err != nil {
			t.Errorf("parse google token form: %v", err)
		}
		if r.Form.Get("code") != "code-123" || r.Form.Get("client_id") != "google-client" ||
			r.Form.Get("client_secret") != "google-secret" ||
			r.Form.Get("redirect_uri") != "http://frontend.test/callback" ||
			r.Form.Get("grant_type") != "authorization_code" {
			t.Errorf("unexpected google token form: %v", r.Form)
		}
		_ = json.NewEncoder(w).Encode(map[string]any{"access_token": "google-access-token", "token_type": "Bearer"})
	})
	mux.HandleFunc("/userinfo", func(w http.ResponseWriter, r *http.Request) {
		if got := r.Header.Get("Authorization"); got != "Bearer google-access-token" {
			t.Errorf("google userinfo authorization=%q", got)
		}
		_ = json.NewEncoder(w).Encode(map[string]any{
			"sub":            "sub-123",
			"email":          "Test.User@Example.com",
			"email_verified": true,
			"name":           "Test User",
			"picture":        "https://images.example.test/g.png",
		})
	})
	server := httptest.NewServer(mux)
	defer server.Close()

	provider := NewGoogleOAuthProvider("google-client", "google-secret")
	provider.HTTPClient = server.Client()
	provider.AuthEndpoint = server.URL + "/auth"
	provider.TokenEndpoint = server.URL + "/token"
	provider.UserInfoEndpoint = server.URL + "/userinfo"

	authURL, err := url.Parse(provider.AuthorizeURL("state-123", "http://frontend.test/callback"))
	if err != nil {
		t.Fatalf("parse google authorize url: %v", err)
	}
	q := authURL.Query()
	if authURL.Path != "/auth" || q.Get("client_id") != "google-client" ||
		q.Get("redirect_uri") != "http://frontend.test/callback" ||
		q.Get("response_type") != "code" || q.Get("state") != "state-123" ||
		q.Get("scope") != "openid email profile" {
		t.Fatalf("unexpected google authorize url: %s", authURL.String())
	}

	profile, err := provider.Exchange(context.Background(), "code-123", "http://frontend.test/callback")
	if err != nil {
		t.Fatalf("google exchange: %v", err)
	}
	if profile.Provider != "google" || profile.ProviderUserID != "sub-123" ||
		profile.Email != "test.user@example.com" || profile.Name != "Test User" ||
		profile.AvatarURL != "https://images.example.test/g.png" || !profile.EmailVerified {
		t.Fatalf("unexpected google profile: %+v", profile)
	}
}

func TestGitHubOAuthProviderAuthorizeAndExchange(t *testing.T) {
	verifiedEmails := true
	mux := http.NewServeMux()
	mux.HandleFunc("/token", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			t.Errorf("github token method=%q", r.Method)
		}
		if err := r.ParseForm(); err != nil {
			t.Errorf("parse github token form: %v", err)
		}
		if r.Form.Get("code") != "code-123" || r.Form.Get("client_id") != "github-client" ||
			r.Form.Get("client_secret") != "github-secret" ||
			r.Form.Get("redirect_uri") != "http://frontend.test/callback" {
			t.Errorf("unexpected github token form: %v", r.Form)
		}
		_ = json.NewEncoder(w).Encode(map[string]any{"access_token": "github-access-token", "token_type": "bearer"})
	})
	mux.HandleFunc("/user", func(w http.ResponseWriter, r *http.Request) {
		if got := r.Header.Get("Authorization"); got != "Bearer github-access-token" {
			t.Errorf("github user authorization=%q", got)
		}
		if got := r.Header.Get("Accept"); got != "application/vnd.github+json" {
			t.Errorf("github user accept=%q", got)
		}
		_ = json.NewEncoder(w).Encode(map[string]any{
			"id":         98765,
			"login":      "octocat",
			"name":       "Octo Cat",
			"email":      "public@example.com",
			"avatar_url": "https://images.example.test/gh.png",
		})
	})
	mux.HandleFunc("/emails", func(w http.ResponseWriter, r *http.Request) {
		if got := r.Header.Get("Authorization"); got != "Bearer github-access-token" {
			t.Errorf("github emails authorization=%q", got)
		}
		emails := []map[string]any{
			{"email": "unverified@example.com", "primary": true, "verified": false},
			{"email": "verified@example.com", "primary": false, "verified": verifiedEmails},
		}
		_ = json.NewEncoder(w).Encode(emails)
	})
	server := httptest.NewServer(mux)
	defer server.Close()

	provider := NewGitHubOAuthProvider("github-client", "github-secret")
	provider.HTTPClient = server.Client()
	provider.AuthEndpoint = server.URL + "/auth"
	provider.TokenEndpoint = server.URL + "/token"
	provider.UserEndpoint = server.URL + "/user"
	provider.EmailsEndpoint = server.URL + "/emails"

	authURL, err := url.Parse(provider.AuthorizeURL("state-123", "http://frontend.test/callback"))
	if err != nil {
		t.Fatalf("parse github authorize url: %v", err)
	}
	q := authURL.Query()
	if authURL.Path != "/auth" || q.Get("client_id") != "github-client" ||
		q.Get("redirect_uri") != "http://frontend.test/callback" ||
		q.Get("state") != "state-123" || q.Get("scope") != "read:user user:email" {
		t.Fatalf("unexpected github authorize url: %s", authURL.String())
	}

	profile, err := provider.Exchange(context.Background(), "code-123", "http://frontend.test/callback")
	if err != nil {
		t.Fatalf("github exchange: %v", err)
	}
	if profile.Provider != "github" || profile.ProviderUserID != "98765" ||
		profile.Email != "verified@example.com" || profile.Name != "Octo Cat" ||
		profile.AvatarURL != "https://images.example.test/gh.png" || !profile.EmailVerified {
		t.Fatalf("unexpected github profile: %+v", profile)
	}

	verifiedEmails = false
	if _, err := provider.Exchange(context.Background(), "code-123", "http://frontend.test/callback"); !errors.Is(err, ErrOAuthEmailUnverified) {
		t.Fatalf("expected unverified email error, got %v", err)
	}
}
