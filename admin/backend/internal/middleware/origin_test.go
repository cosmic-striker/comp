package middleware

import "testing"

func TestOriginAllowedPolicy(t *testing.T) {
	allowed := "https://portal.example.com,http://localhost:3006,https://custom.test:8443"

	accept := []string{
		"https://portal.example.com",
		"http://localhost:3006",
		"https://custom.test:8443",
		"https://exoquest.dev",
		"http://exoquest.dev",
		"https://trail.exoquest.dev",
		"https://trail.nip.io",
		"https://a.b.nip.io:8443",
	}
	for _, origin := range accept {
		if !OriginAllowed(origin, allowed, "production") {
			t.Errorf("expected origin to be allowed: %q", origin)
		}
	}

	if !OriginAllowed("http://localhost:3002", "", "development") {
		t.Error("expected loopback to be allowed in development")
	}
	if !OriginAllowed("http://trail.localhost:3002", "", "development") {
		t.Error("expected localhost subdomain to be allowed in development")
	}
	if !OriginAllowed("http://127.0.0.1:3002", "", "development") {
		t.Error("expected 127.0.0.1 to be allowed in development")
	}
	if OriginAllowed("http://localhost:3002", "", "production") {
		t.Error("loopback must not be implicitly allowed in production")
	}
	if OriginAllowed("http://localhost:3002", allowed, "production") {
		t.Error("unconfigured loopback must not be allowed in production")
	}
	if !OriginAllowed("http://adminasdf.localhost:3006", allowed, "production") {
		t.Error("expected localhost subdomain on configured port to be allowed")
	}
	if OriginAllowed("http://adminasdf.localhost:3002", allowed, "production") {
		t.Error("localhost subdomain on unconfigured port must be rejected")
	}
	if OriginAllowed("http://a.b.localhost:3006", allowed, "production") {
		t.Error("nested localhost subdomain must be rejected")
	}
	if OriginAllowed("http://adminasdf.localhost:3006", "", "production") {
		t.Error("unconfigured localhost subdomain must not be allowed in production")
	}

	reject := []string{
		"",
		"null",
		"ftp://exoquest.dev",
		"https://exoquest.dev/",
		"https://exoquest.dev/path",
		"https://exoquest.dev?x=1",
		"https://exoquest.dev#fragment",
		"https://exoquest.dev.",
		"https://evil-exoquest.dev",
		"https://exoquest.dev.evil.com",
		"https://exoquest.dev@evil.com",
		"https://user:pass@exoquest.dev",
		"https://notexoquest.dev",
		"https://evilnip.io",
		"https://nip.io.evil.com",
		"http://localhost.evil.com",
		"http://127.0.0.1.evil.com",
		"https://portal.example.com.evil.com",
	}
	for _, origin := range reject {
		if OriginAllowed(origin, allowed, "development") {
			t.Errorf("expected origin to be rejected: %q", origin)
		}
	}
}

func TestCORSOriginAllowedMissingOrigin(t *testing.T) {
	if !CORSOriginAllowed("", "", "production") {
		t.Error("missing Origin is allowed for non-browser CORS requests")
	}
	if CORSOriginAllowed("https://evil.example", "", "production") {
		t.Error("foreign Origin must be rejected")
	}
}
