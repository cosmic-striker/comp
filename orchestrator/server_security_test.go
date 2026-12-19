package main

import (
	"bytes"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestCreateDoesNotReuseAnotherCallersInstance(t *testing.T) {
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
		Registries:             []string{"docker.io"},
	}
	st := NewStore(filepath.Join(t.TempDir(), "state.json"))
	instanceID := "11111111-1111-1111-1111-111111111111"
	compID := "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"
	otherCompID := "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb"
	owner := "owner-1"
	now := time.Now().UTC()
	st.Put(&Instance{
		ID:            instanceID,
		Scope:         "competition",
		CompetitionID: compID,
		OwnerKey:      owner,
		Image:         "nginx:alpine",
		Status:        "running",
		CreatedAt:     now,
		ExpiresAt:     now.Add(time.Hour),
	})
	svc := NewService(cfg, &Docker{bin: "docker"}, st)
	h := svc.Handler(compSecret, "")

	post := func(secret, body string) *httptest.ResponseRecorder {
		rec := httptest.NewRecorder()
		req := httptest.NewRequest("POST", "/v1/instances", bytes.NewBufferString(body))
		req.Header.Set("Authorization", "Bearer "+secret)
		h.ServeHTTP(rec, req)
		return rec
	}

	ownerBody := func(scope, cid, ownerKey string) string {
		return `{"id":"` + instanceID + `","scope":"` + scope + `","competitionId":"` + cid + `","ownerKey":"` + ownerKey + `","image":"nginx:alpine"}`
	}

	// Same normalized ownership is idempotent and returns the existing instance.
	rec := post(compSecret, ownerBody("competition", compID, owner))
	if rec.Code != 200 || !strings.Contains(rec.Body.String(), instanceID) {
		t.Fatalf("same owner idempotent create: status=%d body=%s", rec.Code, rec.Body.String())
	}

	// Another owner using the same instance ID must not receive the instance.
	rec = post(compSecret, ownerBody("competition", compID, "owner-2"))
	if rec.Code != 409 {
		t.Fatalf("different owner reuse: got %d want 409 body=%s", rec.Code, rec.Body.String())
	}
	if strings.Contains(rec.Body.String(), instanceID) || strings.Contains(rec.Body.String(), "localhost") {
		t.Fatalf("reuse denial leaked instance details: %s", rec.Body.String())
	}

	// Another competition with the same owner must not reuse it either.
	rec = post(compSecret, ownerBody("competition", otherCompID, owner))
	if rec.Code != 409 {
		t.Fatalf("different competition reuse: got %d want 409 body=%s", rec.Code, rec.Body.String())
	}

	// Caller credential scope is enforced from context; practice cannot reuse a competition instance.
	rec = post(practiceSecret, ownerBody("practice", compID, owner))
	if rec.Code != 403 {
		t.Fatalf("practice caller reusing competition instance: got %d want 403 body=%s", rec.Code, rec.Body.String())
	}

	// The stored instance remains untouched by rejected requests.
	got, ok := st.Get(instanceID)
	if !ok || got.Status != "running" || got.OwnerKey != owner || got.Scope != "competition" {
		t.Fatalf("instance state changed after rejected requests: %+v ok=%v", got, ok)
	}
}

func TestCreateReuseNormalizesStoredOwnership(t *testing.T) {
	secret := strings.Repeat("s", 32)
	cfg := &Config{
		Secret:                 secret,
		PublishHost:            "127.0.0.1",
		PublicHost:             "localhost",
		PortMin:                20000,
		PortMax:                29999,
		MaxTTLSeconds:          3600,
		MaxInstances:           100,
		MaxPerCompetition:      50,
		CompetitionConcurrency: 8,
		Isolation:              "off",
		Registries:             []string{"docker.io"},
	}
	st := NewStore(filepath.Join(t.TempDir(), "state.json"))
	instanceID := "22222222-2222-2222-2222-222222222222"
	compID := "CCCCCCCC-CCCC-CCCC-CCCC-CCCCCCCCCCCC"
	now := time.Now().UTC()
	st.Put(&Instance{
		ID:            instanceID,
		Scope:         " Competition ",
		CompetitionID: " " + compID + " ",
		OwnerKey:      " owner-1 ",
		Image:         "nginx:alpine",
		Status:        "running",
		CreatedAt:     now,
		ExpiresAt:     now.Add(time.Hour),
	})
	svc := NewService(cfg, &Docker{bin: "docker"}, st)
	h := svc.Handler(secret, "")
	body := `{"id":"` + instanceID + `","scope":"competition","competitionId":"` + strings.ToLower(compID) + `","ownerKey":"owner-1","image":"nginx:alpine"}`
	rec := httptest.NewRecorder()
	req := httptest.NewRequest("POST", "/v1/instances", bytes.NewBufferString(body))
	req.Header.Set("Authorization", "Bearer "+secret)
	h.ServeHTTP(rec, req)
	if rec.Code != 200 {
		t.Fatalf("normalized ownership reuse: got %d want 200 body=%s", rec.Code, rec.Body.String())
	}
}
