package main

import (
	"encoding/json"
	"os"
	"path/filepath"
	"sync"
	"time"
)

type HostPort struct {
	Container int    `json:"container"`
	Protocol  string `json:"protocol"`
	Host      int    `json:"host"`
}

// Instance is the orchestrator's record of one container. The container's labels carry the same identity, so a lost state file can
// be rebuilt, and an unknown labelled container is treated as an orphan and removed.
type Instance struct {
	ID            string     `json:"id"`
	Scope         string     `json:"scope,omitempty"`
	CompetitionID string     `json:"competitionId"`
	OwnerKey      string     `json:"ownerKey"`
	Image         string     `json:"image"`
	ContainerName string     `json:"containerName"`
	Network       string     `json:"network"`
	Ports         []HostPort `json:"ports"`
	CreatedAt     time.Time  `json:"createdAt"`
	ExpiresAt     time.Time  `json:"expiresAt"`
	Status        string     `json:"status"` // running | ended
	EndReason     string     `json:"endReason,omitempty"`
	ExitCode      *int       `json:"exitCode,omitempty"`
	EndedAt       *time.Time `json:"endedAt,omitempty"`
	Renewals      int        `json:"renewals"`
	Profile       Profile    `json:"profile"`
	Host          string     `json:"host,omitempty"` // filled in responses
}

type Event struct {
	Seq           int64     `json:"seq"`
	At            time.Time `json:"at"`
	Kind          string    `json:"kind"` // created | renewed | expired | removed | exited | oom | gone | orphan_removed | create_failed
	InstanceID    string    `json:"instanceId,omitempty"`
	CompetitionID string    `json:"competitionId,omitempty"`
	Detail        string    `json:"detail,omitempty"`
}

const (
	keepEnded = 15 * time.Minute // ended records stay readable so the caller can learn why an instance stopped
	maxEvents = 1000
)

type Store struct {
	mu     sync.Mutex
	items  map[string]*Instance
	events []Event
	seq    int64
	file   string
}

func NewStore(file string) *Store {
	s := &Store{items: map[string]*Instance{}, file: file}
	s.load()
	return s
}

func (s *Store) load() {
	b, err := os.ReadFile(s.file)
	if err != nil {
		return
	}
	var list []*Instance
	if json.Unmarshal(b, &list) == nil {
		for _, i := range list {
			s.items[i.ID] = i
		}
	}
}

// saveLocked writes the state atomically (temp file, then rename). Callers hold s.mu.
func (s *Store) saveLocked() {
	list := make([]*Instance, 0, len(s.items))
	for _, i := range s.items {
		list = append(list, i)
	}
	b, _ := json.MarshalIndent(list, "", " ")
	if err := os.MkdirAll(filepath.Dir(s.file), 0o700); err != nil {
		return
	}
	tmp := s.file + ".tmp"
	if os.WriteFile(tmp, b, 0o600) == nil {
		_ = os.Rename(tmp, s.file)
	}
}

func (s *Store) Get(id string) (*Instance, bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	i, ok := s.items[id]
	if !ok {
		return nil, false
	}
	c := *i
	return &c, true
}

func (s *Store) Put(i *Instance) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.items[i.ID] = i
	s.saveLocked()
}

func (s *Store) Update(id string, fn func(*Instance)) (*Instance, bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	i, ok := s.items[id]
	if !ok {
		return nil, false
	}
	fn(i)
	s.saveLocked()
	c := *i
	return &c, true
}

func (s *Store) Delete(id string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	delete(s.items, id)
	s.saveLocked()
}

// List returns copies, optionally filtered; ended records are included only when asked for.
func (s *Store) List(competition, owner string, includeEnded bool) []Instance {
	s.mu.Lock()
	defer s.mu.Unlock()
	out := []Instance{}
	for _, i := range s.items {
		if (competition != "" && i.CompetitionID != competition) || (owner != "" && i.OwnerKey != owner) || (!includeEnded && i.Status != "running") {
			continue
		}
		out = append(out, *i)
	}
	return out
}

// UsedHostPorts are the host ports held by running instances.
func (s *Store) UsedHostPorts() map[int]bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	used := map[int]bool{}
	for _, i := range s.items {
		if i.Status == "running" {
			for _, p := range i.Ports {
				used[p.Host] = true
			}
		}
	}
	return used
}

func (s *Store) Counts(competition string) (total, perCompetition int) {
	s.mu.Lock()
	defer s.mu.Unlock()
	for _, i := range s.items {
		if i.Status == "running" {
			total++
			if i.CompetitionID == competition {
				perCompetition++
			}
		}
	}
	return
}

func (s *Store) ScopeCount(scope string) int {
	s.mu.Lock()
	defer s.mu.Unlock()
	n := 0
	for _, i := range s.items {
		sc := i.Scope
		if sc == "" {
			sc = "competition"
		}
		if i.Status == "running" && sc == scope {
			n++
		}
	}
	return n
}

func (s *Store) AddEvent(kind, instance, competition, detail string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.seq++
	s.events = append(s.events, Event{Seq: s.seq, At: time.Now().UTC(), Kind: kind, InstanceID: instance, CompetitionID: competition, Detail: detail})
	if len(s.events) > maxEvents {
		s.events = s.events[len(s.events)-maxEvents:]
	}
}

func (s *Store) EventsSince(seq int64) []Event {
	s.mu.Lock()
	defer s.mu.Unlock()
	out := []Event{}
	for _, e := range s.events {
		if e.Seq > seq {
			out = append(out, e)
		}
	}
	return out
}

// Prune forgets ended records older than keepEnded.
func (s *Store) Prune(now time.Time) {
	s.mu.Lock()
	defer s.mu.Unlock()
	changed := false
	for id, i := range s.items {
		if i.Status == "ended" && i.EndedAt != nil && now.Sub(*i.EndedAt) > keepEnded {
			delete(s.items, id)
			changed = true
		}
	}
	if changed {
		s.saveLocked()
	}
}
