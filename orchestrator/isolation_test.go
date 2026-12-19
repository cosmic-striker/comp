package main

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"unicode/utf8"
)

func TestScopeAllowedDefaultsTargetToCompetition(t *testing.T) {
	if scopeAllowed("competition", "") != true {
		t.Fatal("expected empty target to match competition caller")
	}
	if scopeAllowed("practice", "") != false {
		t.Fatal("expected empty target to reject practice caller")
	}
}

func TestScopeAllowedAllCallerCanAccessAnyScope(t *testing.T) {
	if !scopeAllowed("all", "practice") || !scopeAllowed("all", "competition") {
		t.Fatal("expected all caller to access any scope")
	}
}

func TestCallerScopeDefaultsToDeny(t *testing.T) {
	r := httptest.NewRequest("GET", "/", nil)
	got := callerScope(r)
	if got != "" {
		t.Fatalf("expected empty scope by default, got %q", got)
	}
	if scopeAllowed(got, "competition") {
		t.Fatal("missing caller scope must not authorize competition scope")
	}
}

func TestCallerScopeReadsContextValue(t *testing.T) {
	r := httptest.NewRequest("GET", "/", nil)
	r = r.WithContext(context.WithValue(r.Context(), callerScopeKey, "practice"))
	if got := callerScope(r); got != "practice" {
		t.Fatalf("expected practice, got %q", got)
	}
}

func TestWriteJSONSetsNoStoreAndStatus(t *testing.T) {
	rec := httptest.NewRecorder()
	writeJSON(rec, http.StatusCreated, map[string]string{"status": "ok"})
	if rec.Code != http.StatusCreated || rec.Header().Get("Cache-Control") != "no-store" {
		t.Fatalf("unexpected response code=%d headers=%v", rec.Code, rec.Header())
	}
}

func TestTrimMsgCollapsesWhitespace(t *testing.T) {
	got := trimMsg("  hello\nworld\r!  ")
	if got != "hello world !" {
		t.Fatalf("unexpected trimmed message %q", got)
	}
}

func TestTrimMsgTruncatesLongMessage(t *testing.T) {
	got := trimMsg(strings.Repeat("x", 300))
	if utf8.RuneCountInString(got) != 241 || !strings.HasSuffix(got, "…") {
		t.Fatalf("expected 241 runes with ellipsis, got %d", utf8.RuneCountInString(got))
	}
}

func TestSizeToMBParsesDockerSize(t *testing.T) {
	if got := sizeToMB("12.3MB (virtual 93.7MB)"); got <= 0 || got > 12.4 {
		t.Fatalf("unexpected MB value %f", got)
	}
}

func TestEgressAllowsWhenNotRequired(t *testing.T) {
	svc := NewService(&Config{}, nil, newTestStore(t))
	if !svc.egressAllows() {
		t.Fatal("expected egress allowed when not required")
	}
}

func TestEgressDisallowedUntilProbePasses(t *testing.T) {
	svc := NewService(&Config{EgressRequire: true}, nil, newTestStore(t))
	if svc.egressAllows() {
		t.Fatal("expected egress disallowed before successful probe")
	}
	svc.egress.last.Store(true)
	if !svc.egressAllows() {
		t.Fatal("expected egress allowed after successful probe")
	}
}

func TestIsoSafeInOffMode(t *testing.T) {
	svc := NewService(&Config{Isolation: "off"}, nil, newTestStore(t))
	if !svc.isoSafe() {
		t.Fatal("expected isoSafe true in off mode")
	}
}

func TestIsolationFreshTrueInOffMode(t *testing.T) {
	svc := NewService(&Config{Isolation: "off"}, nil, newTestStore(t))
	if !svc.isolationFresh(context.Background()) {
		t.Fatal("expected isolationFresh true in off mode")
	}
}

func TestIsoSafeFalseBeforeSuccessfulCheck(t *testing.T) {
	svc := NewService(&Config{Isolation: "enforce"}, nil, newTestStore(t))
	if svc.isoSafe() {
		t.Fatal("expected isoSafe false before isolation check")
	}
}

func TestCheckIsolationReportsDockerUnreachable(t *testing.T) {
	svc := NewService(&Config{Isolation: "off"}, &Docker{bin: "false"}, newTestStore(t))
	st := svc.CheckIsolation(context.Background(), false)
	if st.Error == "" || st.RuleOK {
		t.Fatalf("expected unreachable error and RuleOK false, got %+v", st)
	}
}
