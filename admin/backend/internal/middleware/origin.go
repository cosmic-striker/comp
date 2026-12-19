package middleware

import (
	"net/url"
	"strings"
)

func parseOrigin(raw string) (string, string, bool) {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return "", "", false
	}
	u, err := url.Parse(raw)
	if err != nil || u.Opaque != "" || u.User != nil || u.Host == "" || u.Path != "" || u.RawQuery != "" || u.Fragment != "" {
		return "", "", false
	}
	scheme := strings.ToLower(u.Scheme)
	if scheme != "http" && scheme != "https" {
		return "", "", false
	}
	host := strings.ToLower(u.Hostname())
	if host == "" || strings.HasSuffix(host, ".") {
		return "", "", false
	}
	port := u.Port()
	canonical := scheme + "://" + host
	if port != "" {
		canonical += ":" + port
	}
	return canonical, host, true
}

func OriginAllowed(origin, allowedOrigins, nodeEnv string) bool {
	canonical, host, ok := parseOrigin(origin)
	if !ok {
		return false
	}
	for _, entry := range strings.Split(allowedOrigins, ",") {
		configured, _, valid := parseOrigin(entry)
		if valid && configured == canonical {
			return true
		}
	}
	if host == "exoquest.dev" || strings.HasSuffix(host, ".exoquest.dev") ||
		host == "nip.io" || strings.HasSuffix(host, ".nip.io") {
		return true
	}
	if strings.EqualFold(strings.TrimSpace(nodeEnv), "development") {
		if host == "localhost" || strings.HasSuffix(host, ".localhost") || host == "127.0.0.1" {
			return true
		}
	}
	return false
}

func CORSOriginAllowed(origin, allowedOrigins, nodeEnv string) bool {
	if origin == "" {
		return true
	}
	return OriginAllowed(origin, allowedOrigins, nodeEnv)
}
