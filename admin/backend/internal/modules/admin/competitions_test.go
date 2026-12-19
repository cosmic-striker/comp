package admin

import (
	"errors"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgconn"
)

func strPtr(s string) *string { return &s }
func intPtr(i int) *int       { return &i }

func validInput() competitionInput {
	start := time.Now()
	return competitionInput{
		Title:     strPtr("My CTF"),
		Slug:      strPtr("my-ctf"),
		Plan:      strPtr("pro"),
		StartTime: &start,
		EndTime:   func() *time.Time { e := start.Add(time.Hour); return &e }(),
	}
}

func TestSlugifyLowercasesAndReplacesSymbols(t *testing.T) {
	if got := slugify("  Hello World!! 2026  "); got != "hello-world-2026" {
		t.Fatalf("unexpected slug %q", got)
	}
}

func TestSlugifyTruncatesTo120Chars(t *testing.T) {
	got := slugify(strings.Repeat("a", 200))
	if len(got) != 120 {
		t.Fatalf("expected length 120, got %d", len(got))
	}
}

func TestRandomPasswordFormat(t *testing.T) {
	pw, err := randomPassword()
	if err != nil {
		t.Fatalf("randomPassword returned error: %v", err)
	}
	if !strings.HasPrefix(pw, "Exo-") || len(pw) != 20 {
		t.Fatalf("unexpected password format %q", pw)
	}
}

func TestValidateCreateRequiresTitle(t *testing.T) {
	in := validInput()
	in.Title = nil
	if msg := in.validate(true); msg == "" {
		t.Fatal("expected validation error for missing title")
	}
}

func TestValidateRejectsInvalidPlan(t *testing.T) {
	in := validInput()
	in.Plan = strPtr("gold")
	if msg := in.validate(true); msg == "" {
		t.Fatal("expected validation error for invalid plan")
	}
}

func TestValidateRejectsEndNotAfterStart(t *testing.T) {
	in := validInput()
	in.EndTime = in.StartTime
	if msg := in.validate(true); msg == "" {
		t.Fatal("expected validation error when endTime equals startTime")
	}
}

func TestValidateNormalizesTitleAndSlug(t *testing.T) {
	in := validInput()
	in.Title = strPtr("  My CTF  ")
	in.Slug = strPtr("  My-CTF  ")
	if msg := in.validate(true); msg != "" {
		t.Fatalf("unexpected validation error: %s", msg)
	}
	if *in.Title != "My CTF" || *in.Slug != "my-ctf" {
		t.Fatalf("unexpected normalized values title=%q slug=%q", *in.Title, *in.Slug)
	}
}

func TestValidateAcceptsValidCreateInput(t *testing.T) {
	in := validInput()
	if msg := in.validate(true); msg != "" {
		t.Fatalf("unexpected validation error: %s", msg)
	}
}

func TestTeamMaxPrefersMaxTeamSize(t *testing.T) {
	in := competitionInput{TeamSize: intPtr(2), MaxTeamSize: intPtr(5)}
	if got := teamMax(&in); got == nil || *got != 5 {
		t.Fatalf("expected 5, got %v", got)
	}
}

func TestTeamMaxFallsBackToTeamSize(t *testing.T) {
	in := competitionInput{TeamSize: intPtr(3)}
	if got := teamMax(&in); got == nil || *got != 3 {
		t.Fatalf("expected 3, got %v", got)
	}
}

func TestIsPublicReturnsFalseForPrivate(t *testing.T) {
	in := competitionInput{Visibility: strPtr(" Private ")}
	got := isPublic(&in)
	if got == nil || *got {
		t.Fatalf("expected false for private visibility, got %v", got)
	}
}

func TestIsPublicReturnsNilWhenUnset(t *testing.T) {
	in := competitionInput{}
	if got := isPublic(&in); got != nil {
		t.Fatalf("expected nil, got %v", *got)
	}
}

func TestUniqueViolationDetectsPostgres23505(t *testing.T) {
	if !uniqueViolation(&pgconn.PgError{Code: "23505"}) {
		t.Fatal("expected 23505 to be detected as unique violation")
	}
}

func TestUniqueViolationIgnoresOtherErrors(t *testing.T) {
	if uniqueViolation(errors.New("random")) {
		t.Fatal("expected non-pg error not to be a unique violation")
	}
}
