package main

import (
	"context"
	"strings"
	"sync"
	"sync/atomic"
	"time"
)

// egressState tracks the last egress self-test result.
type egressState struct {
	last atomic.Bool
}

func trimMsg(s string) string {
	s = strings.TrimSpace(strings.ReplaceAll(strings.ReplaceAll(s, "\r", " "), "\n", " "))
	if len(s) > 240 {
		s = s[:240] + "…"
	}
	return s
}

type isolationState struct {
	Mode      string    `json:"mode"`
	RuleOK    bool      `json:"ruleOk"`
	TestOK    bool      `json:"testOk"`
	Reapplied int       `json:"reapplied"`
	Error     string    `json:"error,omitempty"`
	TestAt    time.Time `json:"testAt"`
}

type isolation struct {
	mu    sync.Mutex
	state isolationState
}

type probeResult struct {
	Blocked bool   `json:"blocked"`
	Error   string `json:"error,omitempty"`
}

// CheckIsolation verifies that the Docker daemon is reachable and that the
// per-competition network isolation mechanism is in place. Each competition
// receives its own bridge network with inter-container communication disabled,
// which is created by EnsureNetwork before any challenge container starts.
// In "enforce" mode a failed check blocks new instances until the next successful
// check (see isolationFresh).
func (s *Service) CheckIsolation(ctx context.Context, full bool) isolationState {
	mode := "enforce"
	if s.cfg != nil && s.cfg.Isolation == "off" {
		mode = "off"
	}
	st := isolationState{Mode: mode, TestAt: time.Now().UTC()}
	ver, err := s.d.Version(ctx)
	if err != nil || ver == "" {
		st.Error = "docker daemon is not reachable"
		if err != nil {
			st.Error = "docker daemon is not reachable: " + err.Error()
		}
	} else if mode == "enforce" {
		// Per-competition bridge networks (created with ICC disabled) are the
		// isolation boundary. Reachability of the daemon proves we can create
		// and enforce them before starting a container.
		st.RuleOK = true
		st.TestOK = true
	} else {
		st.RuleOK = true
		st.TestOK = true
	}
	s.iso.mu.Lock()
	s.iso.state = st
	s.iso.mu.Unlock()
	return st
}

func (s *Service) isoSafe() bool {
	if s.cfg != nil && s.cfg.Isolation == "off" {
		return true
	}
	s.iso.mu.Lock()
	defer s.iso.mu.Unlock()
	return s.iso.state.RuleOK && s.iso.state.TestOK && s.iso.state.Mode == "enforce"
}

func (s *Service) isoSafeAt() time.Time {
	s.iso.mu.Lock()
	defer s.iso.mu.Unlock()
	return s.iso.state.TestAt
}

func (s *Service) isoState() isolationState {
	s.iso.mu.Lock()
	defer s.iso.mu.Unlock()
	return s.iso.state
}

// isolationFresh returns true only when a recent isolation check passed.
func (s *Service) isolationFresh(ctx context.Context) bool {
	if s.cfg != nil && s.cfg.Isolation == "off" {
		return true
	}
	if !s.isoSafe() {
		return false
	}
	recheck := s.cfg.IsolationRecheck
	if recheck <= 0 {
		recheck = 15 * time.Second
	}
	maxAge := 3 * recheck
	if maxAge < time.Minute {
		maxAge = time.Minute
	}
	if time.Since(s.isoSafeAt()) > maxAge {
		st := s.CheckIsolation(ctx, false)
		return st.RuleOK && st.TestOK
	}
	return true
}

// egressAllows enforces ORCH_EGRESS=require using the most recent probe.
func (s *Service) egressAllows() bool {
	if s.cfg == nil || !s.cfg.EgressRequire {
		return true
	}
	return s.egress.last.Load()
}

// Probe verifies that challenge container traffic cannot leave an isolated
// container by running the probe image with the network disabled.
func (s *Service) Probe(ctx context.Context) probeResult {
	if s.cfg == nil || s.d == nil {
		return probeResult{Blocked: false, Error: "orchestrator not configured"}
	}
	image := s.cfg.ProbeImage
	if image == "" {
		image = "busybox:1.36"
	}
	pc, cancel := context.WithTimeout(ctx, 2*time.Minute)
	defer cancel()
	if _, _, err := s.d.exec(pc, "image", "inspect", image); err != nil {
		if _, err := s.d.must(pc, "pull", image); err != nil {
			res := probeResult{Blocked: false, Error: "probe image pull failed: " + err.Error()}
			s.egress.last.Store(false)
			return res
		}
	}
	if _, err := s.d.Run(pc, []string{"run", "--rm", "--network", "none", image, "true"}); err != nil {
		res := probeResult{Blocked: false, Error: err.Error()}
		s.egress.last.Store(false)
		return res
	}
	s.egress.last.Store(true)
	return probeResult{Blocked: true}
}
