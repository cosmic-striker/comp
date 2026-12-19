package warden_test

import (
	"context"
	"testing"
	"time"

	"github.com/ExoQuest/exoquest-competition-config-backend-go/internal/config"
	"github.com/ExoQuest/exoquest-competition-config-backend-go/internal/database"
	"github.com/ExoQuest/exoquest-competition-config-backend-go/internal/modules/warden"
)

func setupTestDB(t *testing.T) {
	cfg := config.LoadConfig()
	_, err := database.ConnectPostgres(cfg)
	if err != nil {
		t.Fatalf("Failed to connect to PostgreSQL: %v", err)
	}
}

func TestGetCompetitionByIDOrSlug(t *testing.T) {
	setupTestDB(t)
	defer database.ClosePostgres()

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	comp, err := warden.GetCompetitionByIDOrSlug(ctx, "onectf")
	if err != nil {
		t.Fatalf("Failed to retrieve competition by slug: %v", err)
	}

	if comp.Slug != "onectf" {
		t.Errorf("Expected slug 'onectf', got '%s'", comp.Slug)
	}
	if comp.Title == "" {
		t.Errorf("Expected non-empty title for onectf")
	}

	t.Logf("Retrieved competition '%s' (ID: %s, Plan: %s, Mode: %s)", comp.Title, comp.ID, comp.Plan, comp.ParticipationType)
}

func TestCheckWardenOrStaffAccess(t *testing.T) {
	setupTestDB(t)
	defer database.ClosePostgres()

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	// "sakeen" is hardcoded platform organizer
	hasAccess, comp, err := warden.CheckWardenOrStaffAccess(ctx, "onectf", "sakeen", "", "organizer")
	if err != nil {
		t.Fatalf("CheckWardenOrStaffAccess returned error: %v", err)
	}
	if !hasAccess || comp == nil {
		t.Fatalf("Expected access to be granted for sakeen, got %v", hasAccess)
	}

	t.Logf("Access check passed for organizer 'sakeen' on competition '%s'", comp.Title)
}

func TestAttachmentSecurityValidation(t *testing.T) {
	// Safe txt file
	safeTxt := []byte("Hello ExoQuest CTF challenge")
	mime, err := warden.ValidateAttachmentSecurity("challenge.txt", safeTxt, 50*1024*1024)
	if err != nil {
		t.Fatalf("Expected safe txt to pass validation, got: %v", err)
	}
	if mime != "text/plain" {
		t.Errorf("Expected mime text/plain, got %s", mime)
	}

	// Blocked executable
	badExe := []byte("MZ...")
	_, errExe := warden.ValidateAttachmentSecurity("payload.exe", badExe, 50*1024*1024)
	if errExe == nil {
		t.Fatalf("Expected .exe to be blocked, but it passed")
	}

	// Size formatting
	if s := warden.FormatFileSize(1024); s != "1 KB" {
		t.Errorf("Expected 1 KB, got %s", s)
	}
	if s := warden.FormatFileSize(5 * 1024 * 1024); s != "5.0 MB" {
		t.Errorf("Expected 5.0 MB, got %s", s)
	}
}
