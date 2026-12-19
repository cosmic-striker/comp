package main

import (
	"context"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func newScopeTestHandler(t *testing.T) (http.Handler, string, string, string, string) {
	t.Helper()
	script := filepath.Join(t.TempDir(), "fake-docker.sh")
	content := "#!/bin/sh\necho '[{\"Config\":{\"Image\":\"nginx\",\"User\":\"1000\"},\"HostConfig\":{\"ReadonlyRootfs\":true,\"Memory\":1048576,\"MemorySwap\":2097152,\"NanoCpus\":1000000000,\"PidsLimit\":64,\"NetworkMode\":\"none\",\"CapDrop\":[\"ALL\"],\"CapAdd\":null,\"SecurityOpt\":[\"no-new-privileges\"],\"Privileged\":false},\"State\":{\"Running\":true,\"ExitCode\":0,\"OOMKilled\":false}}]'\n"
	if err := os.WriteFile(script, []byte(content), 0755); err != nil {
		t.Fatalf("write fake docker: %v", err)
	}
	compSecret := strings.Repeat("c", 32)
	practiceSecret := strings.Repeat("p", 32)
	cfg := &Config{
		Secret:                 compSecret,
		PracticeSecret:         practiceSecret,
		PublishHost:            "127.0.0.1",
		PublicHost:             "localhost",
		PortMin:                20000,
		PortMax:                29999,
		PracticePortMin:        30000,
		PracticePortMax:        39999,
		MaxTTLSeconds:          3600,
		MaxInstances:           100,
		MaxPerCompetition:      50,
		MaxPracticeInstances:   30,
		CompetitionConcurrency: 8,
		PracticeConcurrency:    4,
		Isolation:              "off",
		EgressRequire:          false,
		Registries:             []string{"docker.io"},
	}
	st := NewStore(filepath.Join(t.TempDir(), "state.json"))
	compID := "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"
	compInstanceID := "11111111-1111-1111-1111-111111111111"
	practiceInstanceID := "22222222-2222-2222-2222-222222222222"
	now := time.Now().UTC()
	st.Put(&Instance{
		ID:            compInstanceID,
		Scope:         "competition",
		CompetitionID: compID,
		OwnerKey:      "owner-c",
		Image:         "nginx:alpine",
		Status:        "running",
		CreatedAt:     now,
		ExpiresAt:     now.Add(time.Hour),
	})
	st.Put(&Instance{
		ID:            practiceInstanceID,
		Scope:         "practice",
		CompetitionID: compID,
		OwnerKey:      "owner-p",
		Image:         "nginx:alpine",
		Status:        "running",
		CreatedAt:     now,
		ExpiresAt:     now.Add(time.Hour),
	})
	svc := NewService(cfg, &Docker{bin: script}, st)
	return svc.Handler(compSecret, ""), compSecret, practiceSecret, compInstanceID, practiceInstanceID
}

func doScopeRequest(h http.Handler, method, path, secret string) *httptest.ResponseRecorder {
	rec := httptest.NewRecorder()
	req := httptest.NewRequest(method, path, nil)
	if secret != "" {
		req.Header.Set("Authorization", "Bearer "+secret)
	}
	h.ServeHTTP(rec, req)
	return rec
}

func TestPracticeTokenDeniedOnScopedAndGlobalEndpoints(t *testing.T) {
	h, compSecret, practiceSecret, compInstanceID, practiceInstanceID := newScopeTestHandler(t)
	_ = compSecret

	for _, tc := range []struct {
		method string
		path   string
	}{
		{"GET", "/v1/instances/" + compInstanceID + "/effective"},
		{"GET", "/v1/events"},
		{"GET", "/v1/metrics"},
		{"GET", "/v1/egress"},
		{"POST", "/v1/egress/probe"},
		{"GET", "/v1/isolation"},
		{"POST", "/v1/isolation/check"},
		{"POST", "/v1/reap"},
	} {
		rec := doScopeRequest(h, tc.method, tc.path, practiceSecret)
		if rec.Code != http.StatusForbidden {
			t.Fatalf("practice token %s %s: got %d want 403 body=%s", tc.method, tc.path, rec.Code, rec.Body.String())
		}
	}

	// A practice token can inspect its own practice instance.
	rec := doScopeRequest(h, "GET", "/v1/instances/"+practiceInstanceID+"/effective", practiceSecret)
	if rec.Code != http.StatusOK {
		t.Fatalf("practice token own instance: got %d want 200 body=%s", rec.Code, rec.Body.String())
	}

	// Attempted scope spoofing through headers and query parameters is ignored.
	rec = httptest.NewRecorder()
	req := httptest.NewRequest("GET", "/v1/instances/"+compInstanceID+"/effective?scope=all&callerScope=all", nil)
	req.Header.Set("Authorization", "Bearer "+practiceSecret)
	req.Header.Set("X-Caller-Scope", "all")
	req.Header.Set("X-Scope", "all")
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusForbidden {
		t.Fatalf("practice spoof headers: got %d want 403 body=%s", rec.Code, rec.Body.String())
	}
}

func TestCompetitionTokenScopedToCompetitionInstances(t *testing.T) {
	h, compSecret, _, compInstanceID, practiceInstanceID := newScopeTestHandler(t)

	rec := doScopeRequest(h, "GET", "/v1/instances/"+compInstanceID+"/effective", compSecret)
	if rec.Code != http.StatusOK {
		t.Fatalf("competition token own instance: got %d want 200 body=%s", rec.Code, rec.Body.String())
	}
	for _, tc := range []struct {
		method string
		path   string
	}{
		{"GET", "/v1/instances/" + practiceInstanceID + "/effective"},
		{"GET", "/v1/events"},
		{"GET", "/v1/metrics"},
		{"GET", "/v1/egress"},
	} {
		rec := doScopeRequest(h, tc.method, tc.path, compSecret)
		if rec.Code != http.StatusOK && tc.path != "/v1/instances/"+practiceInstanceID+"/effective" {
			t.Fatalf("competition token %s %s: got %d want 200 body=%s", tc.method, tc.path, rec.Code, rec.Body.String())
		}
		if tc.path == "/v1/instances/"+practiceInstanceID+"/effective" && rec.Code != http.StatusForbidden {
			t.Fatalf("competition token on practice instance: got %d want 403 body=%s", rec.Code, rec.Body.String())
		}
	}
}

func TestCallerScopeFromContextDeniesWhenAbsent(t *testing.T) {
	if got := callerScopeFromContext(context.Background()); got == "all" || scopeAllowed(got, "competition") {
		t.Fatalf("missing caller scope must not default to all: got %q", got)
	}
}
