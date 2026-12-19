package main

import (
	"path/filepath"
	"testing"
	"time"
)

func newTestStore(t *testing.T) *Store {
	t.Helper()
	return NewStore(filepath.Join(t.TempDir(), "state.json"))
}

func TestStorePutGetReturnsCopy(t *testing.T) {
	st := newTestStore(t)
	st.Put(&Instance{ID: "i1", Status: "running"})
	got, ok := st.Get("i1")
	if !ok {
		t.Fatal("expected instance to be found")
	}
	got.Status = "ended"
	again, _ := st.Get("i1")
	if again.Status != "running" {
		t.Fatalf("expected stored instance to be unchanged, got %q", again.Status)
	}
}

func TestStoreUpdateAppliesMutation(t *testing.T) {
	st := newTestStore(t)
	st.Put(&Instance{ID: "i1", Status: "running"})
	upd, ok := st.Update("i1", func(i *Instance) { i.Renewals = 3 })
	if !ok || upd.Renewals != 3 {
		t.Fatalf("expected renewals 3, got %+v (%v)", upd, ok)
	}
}

func TestStoreDeleteRemovesInstance(t *testing.T) {
	st := newTestStore(t)
	st.Put(&Instance{ID: "i1", Status: "running"})
	st.Delete("i1")
	if _, ok := st.Get("i1"); ok {
		t.Fatal("expected instance to be deleted")
	}
}

func TestStoreListFiltersByCompetition(t *testing.T) {
	st := newTestStore(t)
	st.Put(&Instance{ID: "i1", CompetitionID: "c1", Status: "running"})
	st.Put(&Instance{ID: "i2", CompetitionID: "c2", Status: "running"})
	list := st.List("c1", "", false)
	if len(list) != 1 || list[0].ID != "i1" {
		t.Fatalf("unexpected list: %+v", list)
	}
}

func TestStoreListExcludesEndedByDefault(t *testing.T) {
	st := newTestStore(t)
	st.Put(&Instance{ID: "i1", Status: "running"})
	st.Put(&Instance{ID: "i2", Status: "ended"})
	if got := len(st.List("", "", false)); got != 1 {
		t.Fatalf("expected 1 running instance, got %d", got)
	}
}

func TestStoreListIncludesEndedWhenRequested(t *testing.T) {
	st := newTestStore(t)
	st.Put(&Instance{ID: "i1", Status: "running"})
	st.Put(&Instance{ID: "i2", Status: "ended"})
	if got := len(st.List("", "", true)); got != 2 {
		t.Fatalf("expected 2 instances, got %d", got)
	}
}

func TestStoreCountsOnlyRunning(t *testing.T) {
	st := newTestStore(t)
	st.Put(&Instance{ID: "i1", CompetitionID: "c1", Status: "running"})
	st.Put(&Instance{ID: "i2", CompetitionID: "c1", Status: "ended"})
	st.Put(&Instance{ID: "i3", CompetitionID: "c2", Status: "running"})
	total, per := st.Counts("c1")
	if total != 2 || per != 1 {
		t.Fatalf("expected total=2 per=1, got total=%d per=%d", total, per)
	}
}

func TestStoreScopeCountDefaultsToCompetition(t *testing.T) {
	st := newTestStore(t)
	st.Put(&Instance{ID: "i1", Status: "running"})
	st.Put(&Instance{ID: "i2", Scope: "practice", Status: "running"})
	if got := st.ScopeCount("competition"); got != 1 {
		t.Fatalf("expected 1 competition instance, got %d", got)
	}
	if got := st.ScopeCount("practice"); got != 1 {
		t.Fatalf("expected 1 practice instance, got %d", got)
	}
}

func TestStoreUsedHostPortsOnlyRunning(t *testing.T) {
	st := newTestStore(t)
	st.Put(&Instance{ID: "i1", Status: "running", Ports: []HostPort{{Host: 20001}}})
	st.Put(&Instance{ID: "i2", Status: "ended", Ports: []HostPort{{Host: 20002}}})
	used := st.UsedHostPorts()
	if !used[20001] || used[20002] {
		t.Fatalf("unexpected used ports: %v", used)
	}
}

func TestStoreEventsSinceFiltersBySequence(t *testing.T) {
	st := newTestStore(t)
	st.AddEvent("created", "i1", "c1", "")
	st.AddEvent("removed", "i1", "c1", "")
	events := st.EventsSince(1)
	if len(events) != 1 || events[0].Kind != "removed" {
		t.Fatalf("unexpected events: %+v", events)
	}
}

func TestStorePruneRemovesOldEndedRecords(t *testing.T) {
	st := newTestStore(t)
	old := time.Now().Add(-time.Hour)
	st.Put(&Instance{ID: "i1", Status: "ended", EndedAt: &old})
	st.Prune(time.Now())
	if _, ok := st.Get("i1"); ok {
		t.Fatal("expected old ended record to be pruned")
	}
}

func TestStorePersistsAcrossReload(t *testing.T) {
	file := filepath.Join(t.TempDir(), "state.json")
	st := NewStore(file)
	st.Put(&Instance{ID: "i1", Status: "running"})
	reloaded := NewStore(file)
	if _, ok := reloaded.Get("i1"); !ok {
		t.Fatal("expected instance to be loaded from state file")
	}
}
