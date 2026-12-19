package mailer

import (
	"strings"
	"testing"
)

func TestExecuteTemplateRendersDataIntoEmailLayout(t *testing.T) {
	out, err := executeTemplate("Hello {{.Name}}", map[string]string{"Name": "Alice"})
	if err != nil {
		t.Fatalf("executeTemplate returned error: %v", err)
	}
	if !strings.Contains(out, "Hello Alice") || !strings.Contains(out, "<!doctype html>") {
		t.Fatalf("expected rendered body wrapped in email layout, got %q", out)
	}
}

func TestExecuteTemplateReturnsErrorOnInvalidTemplate(t *testing.T) {
	if _, err := executeTemplate("{{.Broken", nil); err == nil {
		t.Fatal("expected error for invalid template syntax")
	}
}
