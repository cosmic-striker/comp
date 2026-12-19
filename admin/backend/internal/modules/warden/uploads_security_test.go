package warden

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/ExoQuest/exoquest-competition-config-backend-go/internal/middleware"
	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"
)

func multipartUploadRequest(t *testing.T, competitionID, filename, content string, includeFile bool) *http.Request {
	t.Helper()
	var buf bytes.Buffer
	mw := multipart.NewWriter(&buf)
	if competitionID != "" {
		if err := mw.WriteField("competitionId", competitionID); err != nil {
			t.Fatalf("write competitionId field: %v", err)
		}
	}
	if includeFile {
		fw, err := mw.CreateFormFile("attachment", filename)
		if err != nil {
			t.Fatalf("create form file: %v", err)
		}
		if _, err := io.WriteString(fw, content); err != nil {
			t.Fatalf("write form file: %v", err)
		}
	}
	if err := mw.Close(); err != nil {
		t.Fatalf("close multipart writer: %v", err)
	}
	req := httptest.NewRequest("POST", "/api/warden/upload-attachment", &buf)
	req.Header.Set("Content-Type", mw.FormDataContentType())
	return req
}

func doAuthRequest(t *testing.T, app *fiber.App, req *http.Request, token string) (int, http.Header, []byte) {
	t.Helper()
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	resp, err := app.Test(req)
	if err != nil {
		t.Fatalf("request failed: %v", err)
	}
	defer resp.Body.Close()
	body, _ := io.ReadAll(resp.Body)
	return resp.StatusCode, resp.Header, body
}

func uploadTestApp() *fiber.App {
	app := fiber.New()
	app.Post("/api/warden/upload-attachment", middleware.AuthRequired, UploadChallengeAttachment)
	app.Get("/api/uploads/:competitionId/:filename", middleware.AuthRequired, GetChallengeAttachment)
	return app
}

func TestChallengeAttachmentUploadRequiresAuthAndCompetitionAccess(t *testing.T) {
	pool := connectAdminTestDB(t)
	compA, slugA := createAdminTestCompetition(t, pool, "live", "")
	compB, _ := createAdminTestCompetition(t, pool, "live", "")
	app := uploadTestApp()
	t.Cleanup(func() {
		_ = os.RemoveAll(filepath.Join("uploads", compA))
		_ = os.Remove("uploads")
	})

	staffA := uuid.NewString()
	usernameA := "warden-a-" + staffA[:8]
	emailA := usernameA + "@example.test"
	if _, err := pool.Exec(context.Background(), `
		INSERT INTO competition.competition_staff (id, competition_id, core_user_id, role, status, username, email)
		VALUES ($1, $2::uuid, $3::uuid, 'warden', 'active', $4, $5)
	`, staffA, compA, uuid.NewString(), usernameA, emailA); err != nil {
		t.Fatalf("insert active staff A: %v", err)
	}
	compAToken, err := middleware.GenerateOrganizerAccessToken(staffA, usernameA, "warden", emailA, compA, false)
	if err != nil {
		t.Fatalf("generate comp A token: %v", err)
	}
	staffB := uuid.NewString()
	usernameB := "warden-b-" + staffB[:8]
	emailB := usernameB + "@example.test"
	if _, err := pool.Exec(context.Background(), `
		INSERT INTO competition.competition_staff (id, competition_id, core_user_id, role, status, username, email)
		VALUES ($1, $2::uuid, $3::uuid, 'warden', 'active', $4, $5)
	`, staffB, compB, uuid.NewString(), usernameB, emailB); err != nil {
		t.Fatalf("insert active staff B: %v", err)
	}
	compBToken, err := middleware.GenerateOrganizerAccessToken(staffB, usernameB, "warden", emailB, compB, false)
	if err != nil {
		t.Fatalf("generate comp B token: %v", err)
	}
	slugToken, err := middleware.GenerateOrganizerAccessToken(staffA, usernameA, "warden", emailA, slugA, false)
	if err != nil {
		t.Fatalf("generate slug token: %v", err)
	}

	status, _, _ := doAuthRequest(t, app, multipartUploadRequest(t, compA, "challenge.txt", "secret challenge text", true), "")
	if status != http.StatusUnauthorized {
		t.Fatalf("unauthenticated upload: got %d want 401", status)
	}

	status, _, _ = doAuthRequest(t, app, multipartUploadRequest(t, "", "challenge.txt", "secret challenge text", true), compAToken)
	if status != http.StatusBadRequest {
		t.Fatalf("upload without competitionId: got %d want 400", status)
	}

	status, _, _ = doAuthRequest(t, app, multipartUploadRequest(t, compB, "challenge.txt", "secret challenge text", true), compAToken)
	if status != http.StatusForbidden {
		t.Fatalf("upload to foreign competition: got %d want 403", status)
	}

	// Upload addressed by slug still stores/returns the canonical competition UUID path.
	status, _, body := doAuthRequest(t, app, multipartUploadRequest(t, slugA, "challenge.txt", "secret challenge text", true), slugToken)
	if status != http.StatusOK {
		t.Fatalf("authorized slug upload: got %d want 200 body=%s", status, body)
	}
	var uploaded struct {
		Success        bool   `json:"success"`
		URL            string `json:"url"`
		StoredFilename string `json:"storedFilename"`
	}
	if err := json.Unmarshal(body, &uploaded); err != nil {
		t.Fatalf("decode upload response: %v body=%s", err, body)
	}
	if !uploaded.Success || uploaded.URL == "" || uploaded.StoredFilename == "" {
		t.Fatalf("unexpected upload response: %s", body)
	}
	wantPrefix := "/api/uploads/" + compA + "/"
	if !strings.HasPrefix(uploaded.URL, wantPrefix) {
		t.Fatalf("upload URL %q does not use canonical competition ID prefix %q", uploaded.URL, wantPrefix)
	}
	storedFile := filepath.Join("uploads", compA, uploaded.StoredFilename)
	if _, err := os.Stat(storedFile); err != nil {
		t.Fatalf("stored upload file not found at canonical path: %v", err)
	}

	getReq := func(path, token string) (int, http.Header, []byte) {
		req := httptest.NewRequest("GET", path, nil)
		return doAuthRequest(t, app, req, token)
	}

	status, headers, downloadBody := getReq(uploaded.URL, compAToken)
	if status != http.StatusOK || string(downloadBody) != "secret challenge text" {
		t.Fatalf("download own attachment: status=%d body=%q", status, downloadBody)
	}
	if headers.Get("X-Content-Type-Options") != "nosniff" {
		t.Fatalf("download missing nosniff header: %q", headers.Get("X-Content-Type-Options"))
	}
	if disposition := headers.Get("Content-Disposition"); !strings.HasPrefix(disposition, "attachment") {
		t.Fatalf("download disposition is not attachment: %q", disposition)
	}

	if status, _, _ := getReq(uploaded.URL, ""); status != http.StatusUnauthorized {
		t.Fatalf("unauthenticated download: got %d want 401", status)
	}
	if status, _, _ := getReq(uploaded.URL, compBToken); status != http.StatusForbidden {
		t.Fatalf("cross-competition download: got %d want 403", status)
	}

	// Traversal and invalid filenames must never serve files outside the competition directory.
	for _, path := range []string{
		"/api/uploads/" + compA + "/..%5Csecret.txt",
		"/api/uploads/" + compA + "/..",
	} {
		status, _, _ := getReq(path, compAToken)
		if status != http.StatusBadRequest && status != http.StatusNotFound && status != http.StatusMovedPermanently {
			t.Fatalf("traversal path %q returned unexpected status %d", path, status)
		}
	}
}
