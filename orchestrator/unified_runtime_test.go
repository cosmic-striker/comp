package main

import (
	"bytes"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestScopedAuthenticationAndAuthorization(t *testing.T) {
	compSec := strings.Repeat("c", 32)
	pracSec := strings.Repeat("p", 32)
	cfg := &Config{
		Secret:                 compSec,
		PracticeSecret:         pracSec,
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
	}
	st := NewStore(filepath.Join(t.TempDir(), "state.json"))
	compInstID := "11111111-1111-1111-1111-111111111111"
	pracInstID := "22222222-2222-2222-2222-222222222222"
	st.Put(&Instance{ID: compInstID, Scope: "competition", CompetitionID: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa", Status: "running", ExpiresAt: time.Now().Add(time.Hour)})
	st.Put(&Instance{ID: pracInstID, Scope: "practice", CompetitionID: "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb", Status: "running", ExpiresAt: time.Now().Add(time.Hour)})

	svc := NewService(cfg, &Docker{bin: "docker"}, st)
	h := svc.Handler(compSec, "")

	// Unauthenticated -> 401
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest("GET", "/v1/instances/"+compInstID, nil))
	if rec.Code != 401 {
		t.Fatalf("expected 401, got %d", rec.Code)
	}

	// Practice secret cannot read competition instance -> 403
	rec = httptest.NewRecorder()
	req := httptest.NewRequest("GET", "/v1/instances/"+compInstID, nil)
	req.Header.Set("Authorization", "Bearer "+pracSec)
	h.ServeHTTP(rec, req)
	if rec.Code != 403 {
		t.Fatalf("expected 403 for practice reading competition instance, got %d", rec.Code)
	}

	// Practice secret CAN read practice instance -> 200
	rec = httptest.NewRecorder()
	req = httptest.NewRequest("GET", "/v1/instances/"+pracInstID, nil)
	req.Header.Set("Authorization", "Bearer "+pracSec)
	h.ServeHTTP(rec, req)
	if rec.Code != 200 {
		t.Fatalf("expected 200 for practice reading practice instance, got %d", rec.Code)
	}

	// Practice secret cannot create competition instance -> 403
	rec = httptest.NewRecorder()
	req = httptest.NewRequest("POST", "/v1/instances", bytes.NewBufferString(`{"id":"33333333-3333-3333-3333-333333333333","scope":"competition","competitionId":"aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa","ownerKey":"u1","image":"nginx:alpine"}`))
	req.Header.Set("Authorization", "Bearer "+pracSec)
	h.ServeHTTP(rec, req)
	if rec.Code != 403 {
		t.Fatalf("expected 403 for practice creating competition instance, got %d", rec.Code)
	}

	// Competition secret cannot delete practice instance -> 403
	rec = httptest.NewRecorder()
	req = httptest.NewRequest("DELETE", "/v1/instances/"+pracInstID, nil)
	req.Header.Set("Authorization", "Bearer "+compSec)
	h.ServeHTTP(rec, req)
	if rec.Code != 403 {
		t.Fatalf("expected 403 for competition deleting practice instance, got %d", rec.Code)
	}

	// Practice list only returns practice instances
	rec = httptest.NewRecorder()
	req = httptest.NewRequest("GET", "/v1/instances", nil)
	req.Header.Set("Authorization", "Bearer "+pracSec)
	h.ServeHTTP(rec, req)
	if rec.Code != 200 || strings.Contains(rec.Body.String(), compInstID) || !strings.Contains(rec.Body.String(), pracInstID) {
		t.Fatalf("practice list leaked competition instance: %s", rec.Body.String())
	}
}

func TestScopedPortRangesAndNetworksAndLabels(t *testing.T) {
	cfg := &Config{
		PublishHost:     "127.0.0.1",
		PortMin:         20000,
		PortMax:         20050,
		PracticePortMin: 30000,
		PracticePortMax: 30050,
		MaxTTLSeconds:   3600,
		Registries:      []string{"docker.io"},
	}
	svc := NewService(cfg, &Docker{bin: "docker"}, NewStore(filepath.Join(t.TempDir(), "state.json")))

	compPort, err := svc.freePort("competition", "tcp", map[int]bool{})
	if err != nil || compPort < 20000 || compPort > 20050 {
		t.Fatalf("competition port out of range: %d (%v)", compPort, err)
	}
	pracPort, err := svc.freePort("practice", "tcp", map[int]bool{})
	if err != nil || pracPort < 30000 || pracPort > 30050 {
		t.Fatalf("practice port out of range: %d (%v)", pracPort, err)
	}

	req := &CreateRequest{
		ID:            "44444444-4444-4444-4444-444444444444",
		Scope:         "practice",
		CompetitionID: "55555555-5555-5555-5555-555555555555",
		UserID:        "user-1",
		ChallengeID:   "chal-1",
		OwnerKey:      "user-1",
		Image:         "nginx:alpine",
		Ports:         []PortSpec{{Container: 80, Protocol: "tcp"}},
	}
	if err := req.Normalize(cfg); err != nil {
		t.Fatalf("normalize failed: %v", err)
	}
	prof := ProfileFor(req)
	if !strings.HasPrefix(prof.Network, "exoq-prac-") {
		t.Fatalf("expected exoq-prac- network for practice, got %q", prof.Network)
	}
	args := strings.Join(RunArgs(req, prof, []int{pracPort}, time.Now().Add(time.Hour), time.Now()), " ")
	for _, want := range []string{"exo.managed=true", "exo.runtime=practice", "exo.user_id=user-1", "exo.challenge_id=chal-1", "exo.instance_id=" + req.ID} {
		if !strings.Contains(args, want) {
			t.Fatalf("expected label %q in docker args: %s", want, args)
		}
	}
}
