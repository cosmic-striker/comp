package warden

import (
	"bytes"
	"context"
	"encoding/json"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"

	"github.com/ExoQuest/exoquest-competition-config-backend-go/internal/middleware"
	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"
)

func multipartNamedFile(t *testing.T, path, field, filename string, content []byte) *http.Request {
	t.Helper()
	var buf bytes.Buffer
	mw := multipart.NewWriter(&buf)
	fw, err := mw.CreateFormFile(field, filename)
	if err != nil {
		t.Fatalf("create form file: %v", err)
	}
	if _, err := fw.Write(content); err != nil {
		t.Fatalf("write multipart file: %v", err)
	}
	if err := mw.Close(); err != nil {
		t.Fatalf("close multipart: %v", err)
	}
	req := httptest.NewRequest("POST", path, &buf)
	req.Header.Set("Content-Type", mw.FormDataContentType())
	return req
}

func TestLegacyAttachmentRejectsUnsafeAndScopesServing(t *testing.T) {
	pool := connectAdminTestDB(t)
	compA, _ := createAdminTestCompetition(t, pool, "live", "")
	compB, _ := createAdminTestCompetition(t, pool, "live", "")
	t.Cleanup(func() {
		_ = os.RemoveAll("uploads")
	})

	staffA := uuid.NewString()
	usernameA := "legacy-a-" + staffA[:8]
	emailA := usernameA + "@example.test"
	if _, err := pool.Exec(context.Background(), `
		INSERT INTO competition.competition_staff (id, competition_id, core_user_id, role, status, username, email)
		VALUES ($1, $2::uuid, $3::uuid, 'warden', 'active', $4, $5)
	`, staffA, compA, uuid.NewString(), usernameA, emailA); err != nil {
		t.Fatalf("insert legacy staff A: %v", err)
	}
	staffB := uuid.NewString()
	usernameB := "legacy-b-" + staffB[:8]
	emailB := usernameB + "@example.test"
	if _, err := pool.Exec(context.Background(), `
		INSERT INTO competition.competition_staff (id, competition_id, core_user_id, role, status, username, email)
		VALUES ($1, $2::uuid, $3::uuid, 'warden', 'active', $4, $5)
	`, staffB, compB, uuid.NewString(), usernameB, emailB); err != nil {
		t.Fatalf("insert legacy staff B: %v", err)
	}
	tokenA, err := middleware.GenerateOrganizerAccessToken(staffA, usernameA, "warden", emailA, compA, false)
	if err != nil {
		t.Fatalf("generate legacy token A: %v", err)
	}
	tokenB, err := middleware.GenerateOrganizerAccessToken(staffB, usernameB, "warden", emailB, compB, false)
	if err != nil {
		t.Fatalf("generate legacy token B: %v", err)
	}

	app := fiber.New()
	app.Post("/api/challenges/upload-attachment", middleware.AuthRequired, UploadAttachment)
	app.Get("/api/uploads/:competitionId/:filename", middleware.AuthRequired, GetChallengeAttachment)
	app.Get("/api/warden/attachments/:filename", middleware.AuthRequired, GetAttachment)
	anonApp := fiber.New()
	anonApp.Get("/api/warden/attachments/:filename", GetAttachment)

	for _, name := range []string{"evil.html", "evil.htm", "evil.svg", "evil.xhtml"} {
		req := multipartNamedFile(t, "/api/challenges/upload-attachment", "attachment", name, []byte("<html><script>alert(1)</script></html>"))
		status, _, body := doAuthRequest(t, app, req, tokenA)
		if status != http.StatusBadRequest {
			t.Fatalf("unsafe legacy attachment %s: got %d want 400 body=%s", name, status, body)
		}
	}
	disguised := multipartNamedFile(t, "/api/challenges/upload-attachment", "attachment", "disguised.png", []byte("<html><script>alert(1)</script></html>"))
	if status, _, body := doAuthRequest(t, app, disguised, tokenA); status != http.StatusBadRequest {
		t.Fatalf("disguised HTML legacy attachment: got %d want 400 body=%s", status, body)
	}

	safeReq := multipartNamedFile(t, "/api/challenges/upload-attachment", "attachment", "handout.txt", []byte("safe handout content"))
	status, _, body := doAuthRequest(t, app, safeReq, tokenA)
	if status != http.StatusCreated && status != http.StatusOK {
		t.Fatalf("safe legacy attachment upload: got %d body=%s", status, body)
	}
	var uploaded struct {
		URL string `json:"url"`
	}
	if err := jsonDecode(body, &uploaded); err != nil {
		t.Fatalf("decode legacy upload response: %v body=%s", err, body)
	}
	if uploaded.URL == "" || !strings.HasPrefix(uploaded.URL, "/api/warden/attachments/") {
		t.Fatalf("unexpected legacy attachment URL: %q body=%s", uploaded.URL, body)
	}

	status, headers, downloadBody := doAuthRequest(t, app, httptest.NewRequest("GET", uploaded.URL, nil), tokenA)
	if status != http.StatusOK || string(downloadBody) != "safe handout content" {
		t.Fatalf("legacy attachment download: status=%d body=%q", status, downloadBody)
	}
	if headers.Get("X-Content-Type-Options") != "nosniff" {
		t.Fatalf("legacy attachment missing nosniff: %q", headers.Get("X-Content-Type-Options"))
	}
	if headers.Get("Content-Disposition") == "" {
		t.Fatal("legacy attachment missing Content-Disposition")
	}
	if ct := headers.Get("Content-Type"); strings.Contains(strings.ToLower(ct), "html") || strings.Contains(strings.ToLower(ct), "svg") {
		t.Fatalf("legacy attachment has unsafe content type: %q", ct)
	}

	if status, _, _ := doAuthRequest(t, app, httptest.NewRequest("GET", uploaded.URL, nil), tokenB); status != http.StatusForbidden {
		t.Fatalf("cross-competition legacy attachment download: got %d want 403", status)
	}
	if status, _, _ := doAuthRequest(t, anonApp, httptest.NewRequest("GET", uploaded.URL, nil), ""); status != http.StatusUnauthorized {
		t.Fatalf("anonymous legacy attachment download: got %d want 401", status)
	}
}

func TestLegacyFaviconRejectsUnsafeAndScopesServing(t *testing.T) {
	pool := connectAdminTestDB(t)
	compA, _ := createAdminTestCompetition(t, pool, "live", "")
	compB, _ := createAdminTestCompetition(t, pool, "live", "")
	t.Cleanup(func() {
		_, _ = pool.Exec(context.Background(), `DELETE FROM competition.media_uploads WHERE filename LIKE $1`, "favicon-%")
	})

	staffA := uuid.NewString()
	usernameA := "favicon-a-" + staffA[:8]
	emailA := usernameA + "@example.test"
	if _, err := pool.Exec(context.Background(), `
		INSERT INTO competition.competition_staff (id, competition_id, core_user_id, role, status, username, email)
		VALUES ($1, $2::uuid, $3::uuid, 'warden', 'active', $4, $5)
	`, staffA, compA, uuid.NewString(), usernameA, emailA); err != nil {
		t.Fatalf("insert favicon staff A: %v", err)
	}
	staffB := uuid.NewString()
	usernameB := "favicon-b-" + staffB[:8]
	emailB := usernameB + "@example.test"
	if _, err := pool.Exec(context.Background(), `
		INSERT INTO competition.competition_staff (id, competition_id, core_user_id, role, status, username, email)
		VALUES ($1, $2::uuid, $3::uuid, 'warden', 'active', $4, $5)
	`, staffB, compB, uuid.NewString(), usernameB, emailB); err != nil {
		t.Fatalf("insert favicon staff B: %v", err)
	}
	tokenA, err := middleware.GenerateOrganizerAccessToken(staffA, usernameA, "warden", emailA, compA, false)
	if err != nil {
		t.Fatalf("generate favicon token A: %v", err)
	}
	tokenB, err := middleware.GenerateOrganizerAccessToken(staffB, usernameB, "warden", emailB, compB, false)
	if err != nil {
		t.Fatalf("generate favicon token B: %v", err)
	}

	app := fiber.New()
	app.Post("/api/warden/uploads/favicon", middleware.AuthRequired, UploadFavicon)
	app.Get("/api/warden/media/:filename", middleware.AuthRequired, GetMedia)
	anonApp := fiber.New()
	anonApp.Get("/api/warden/media/:filename", GetMedia)

	for _, name := range []string{"favicon.svg", "favicon.html", "favicon.xhtml"} {
		req := multipartNamedFile(t, "/api/warden/uploads/favicon", "file", name, []byte("<svg xmlns=\"http://www.w3.org/2000/svg\"><script>alert(1)</script></svg>"))
		status, _, body := doAuthRequest(t, app, req, tokenA)
		if status != http.StatusBadRequest {
			t.Fatalf("unsafe favicon %s: got %d want 400 body=%s", name, status, body)
		}
	}
	disguised := multipartNamedFile(t, "/api/warden/uploads/favicon", "file", "favicon.png", []byte("<html><script>alert(1)</script></html>"))
	if status, _, body := doAuthRequest(t, app, disguised, tokenA); status != http.StatusBadRequest {
		t.Fatalf("disguised favicon HTML: got %d want 400 body=%s", status, body)
	}

	png := append([]byte{0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A}, []byte("minimal-png-payload")...)
	safeReq := multipartNamedFile(t, "/api/warden/uploads/favicon", "file", "safe.png", png)
	status, _, body := doAuthRequest(t, app, safeReq, tokenA)
	if status != http.StatusOK && status != http.StatusCreated {
		t.Fatalf("safe favicon upload: got %d body=%s", status, body)
	}
	var uploaded struct {
		URL      string `json:"url"`
		Filename string `json:"filename"`
	}
	if err := jsonDecode(body, &uploaded); err != nil {
		t.Fatalf("decode favicon response: %v body=%s", err, body)
	}
	if uploaded.URL == "" || !strings.HasPrefix(uploaded.URL, "/api/warden/media/") {
		t.Fatalf("unexpected favicon URL: %q body=%s", uploaded.URL, body)
	}

	status, headers, data := doAuthRequest(t, app, httptest.NewRequest("GET", uploaded.URL, nil), tokenA)
	if status != http.StatusOK || !bytes.Equal(data, png) {
		t.Fatalf("safe favicon fetch: status=%d body=%q", status, data)
	}
	if headers.Get("X-Content-Type-Options") != "nosniff" {
		t.Fatalf("favicon missing nosniff: %q", headers.Get("X-Content-Type-Options"))
	}
	if headers.Get("Content-Disposition") == "" {
		t.Fatal("favicon missing Content-Disposition")
	}
	if ct := strings.ToLower(headers.Get("Content-Type")); !strings.HasPrefix(ct, "image/") || strings.Contains(ct, "svg") {
		t.Fatalf("favicon has unsafe content type: %q", ct)
	}
	if status, _, _ := doAuthRequest(t, app, httptest.NewRequest("GET", uploaded.URL, nil), tokenB); status != http.StatusForbidden {
		t.Fatalf("cross-competition favicon fetch: got %d want 403", status)
	}
	if status, _, _ := doAuthRequest(t, anonApp, httptest.NewRequest("GET", uploaded.URL, nil), ""); status != http.StatusUnauthorized {
		t.Fatalf("anonymous favicon fetch: got %d want 401", status)
	}
}

func jsonDecode(data []byte, v any) error {
	return json.Unmarshal(data, v)
}
