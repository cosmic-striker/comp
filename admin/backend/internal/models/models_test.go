package models

import (
	"testing"
	"time"
)

func TestSolveGetTimeReturnsSolvedAt(t *testing.T) {
	solvedAt := time.Date(2026, 2, 3, 4, 5, 6, 0, time.UTC)
	s := &Solve{SolvedAt: solvedAt}
	if got := s.GetTime(); !got.Equal(solvedAt) {
		t.Fatalf("expected %v, got %v", solvedAt, got)
	}
}
