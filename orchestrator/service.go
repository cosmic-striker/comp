package main

import (
	"context"
	"fmt"
	"math/rand"
	"net"
	"strings"
	"sync"
	"sync/atomic"
	"time"
)

type apiErr struct {
	Status int
	Msg    string
}

func (e *apiErr) Error() string { return e.Msg }

type Service struct {
	cfg           *Config
	d             *Docker
	st            *Store
	createMu      sync.Mutex        // protects only fast in-memory reservations (creating, reservedPorts) and network cleanup
	creating      map[string]string // in-flight instance ID -> scope ("competition"|"practice")
	reservedPorts map[int]bool      // ports reserved by in-flight Create calls
	compSem       chan struct{}     // bounded concurrency lane for competition starts
	pracSem       chan struct{}     // isolated bounded concurrency lane for practice starts

	expired, exited, oomKilled, orphans, reapErrors, created, createFailed, storageKilled atomic.Int64
	lastReap                                                                              atomic.Int64
	egress                                                                                egressState
	iso                                                                                   isolation
}

func NewService(cfg *Config, d *Docker, st *Store) *Service {
	compConc := cfg.CompetitionConcurrency
	if compConc <= 0 {
		compConc = 16
	}
	pracConc := cfg.PracticeConcurrency
	if pracConc <= 0 {
		pracConc = 8
	}
	return &Service{
		cfg:           cfg,
		d:             d,
		st:            st,
		creating:      map[string]string{},
		reservedPorts: map[int]bool{},
		compSem:       make(chan struct{}, compConc),
		pracSem:       make(chan struct{}, pracConc),
	}
}

func (s *Service) acquireLane(ctx context.Context, scope string) (func(), error) {
	sem := s.compSem
	if scope == "practice" {
		sem = s.pracSem
	}
	select {
	case sem <- struct{}{}:
		return func() { <-sem }, nil
	case <-ctx.Done():
		return nil, &apiErr{503, "instance queue is busy; try again shortly"}
	}
}

func (s *Service) view(i *Instance) *Instance {
	c := *i
	c.Host = s.cfg.PublicHost
	return &c
}

func instanceOwnershipMatches(existing *Instance, req *CreateRequest) bool {
	return strings.EqualFold(strings.TrimSpace(existing.Scope), strings.TrimSpace(req.Scope)) &&
		strings.EqualFold(strings.TrimSpace(existing.CompetitionID), strings.TrimSpace(req.CompetitionID)) &&
		strings.TrimSpace(existing.OwnerKey) == strings.TrimSpace(req.OwnerKey)
}

// Create starts a hardened container. It is idempotent on the instance id only for the same scope, competition and owner.
func (s *Service) Create(ctx context.Context, req *CreateRequest) (*Instance, bool, error) {
	if err := req.Normalize(s.cfg); err != nil {
		return nil, false, &apiErr{400, err.Error()}
	}
	caller := callerScopeFromContext(ctx)
	if !scopeAllowed(caller, req.Scope) {
		return nil, false, &apiErr{403, "credential is not authorized for this runtime scope"}
	}
	if !s.isolationFresh(ctx) {
		return nil, false, &apiErr{503, "isolation between competitions is not verified right now, so no instance can start; the operator must check the orchestrator's /v1/isolation report"}
	}
	if !s.egressAllows() {
		return nil, false, &apiErr{503, "outbound and host network access from challenge containers is not blocked, and this orchestrator is configured to require that; ask the operator to apply the egress firewall rules"}
	}
	if existing, ok := s.st.Get(req.ID); ok {
		if !scopeAllowed(caller, existing.Scope) {
			return nil, false, &apiErr{403, "credential is not authorized for this runtime scope"}
		}
		if existing.Status != "running" || !instanceOwnershipMatches(existing, req) {
			return nil, false, &apiErr{409, "that instance id was already used"}
		}
		return s.view(existing), false, nil
	}
	had := s.d.HasImage(ctx, req.Image)
	detected, imageUser, err := s.d.ImageInfo(ctx, req.Image)
	if err != nil {
		s.createFailed.Add(1)
		s.st.AddEvent("create_failed", req.ID, req.CompetitionID, trimMsg(err.Error()))
		return nil, false, &apiErr{422, trimMsg(err.Error())}
	}
	_ = imageUser
	if mb := s.d.ImageSizeMB(ctx, req.Image); mb > float64(s.cfg.MaxImageMB) {
		if !had {
			s.d.RemoveImage(ctx, req.Image) // do not keep an oversized image this request had to download
		}
		s.createFailed.Add(1)
		s.st.AddEvent("create_failed", req.ID, req.CompetitionID, fmt.Sprintf("image too large: %.0f MB", mb))
		return nil, false, &apiErr{422, fmt.Sprintf("the image is %.0f MB; the limit is %d MB", mb, s.cfg.MaxImageMB)}
	}
	if len(req.Ports) == 0 {
		req.Ports = detected
		if len(req.Ports) > maxPortsPerInstance {
			req.Ports = req.Ports[:maxPortsPerInstance]
		}
	}
	if len(req.Ports) == 0 {
		return nil, false, &apiErr{400, "the image declares no ports; configure at least one port"}
	}

	releaseLane, lerr := s.acquireLane(ctx, req.Scope)
	if lerr != nil {
		return nil, false, lerr
	}
	defer releaseLane()

	// Fast critical section: check quotas (including in-flight starts) and mark this ID as creating.
	s.createMu.Lock()
	if _, inflight := s.creating[req.ID]; inflight {
		s.createMu.Unlock()
		return nil, false, &apiErr{409, "that instance is already starting"}
	}
	total, perComp := s.st.Counts(req.CompetitionID)
	inFlightTotal := len(s.creating)
	inFlightScope := 0
	for _, sc := range s.creating {
		if sc == req.Scope {
			inFlightScope++
		}
	}
	if total+inFlightTotal >= s.cfg.MaxInstances {
		s.createMu.Unlock()
		return nil, false, &apiErr{429, "the platform is at its instance limit; try again later"}
	}
	if req.Scope == "practice" && s.cfg.MaxPracticeInstances > 0 && s.st.ScopeCount("practice")+inFlightScope >= s.cfg.MaxPracticeInstances {
		s.createMu.Unlock()
		return nil, false, &apiErr{429, "practice instances are at capacity; try again shortly"}
	}
	if req.Scope != "practice" && perComp >= s.cfg.MaxPerCompetition {
		s.createMu.Unlock()
		return nil, false, &apiErr{429, "this competition is at its instance limit"}
	}
	s.creating[req.ID] = req.Scope
	s.createMu.Unlock()

	var reserved []int
	releaseReservation := func() {
		s.createMu.Lock()
		for _, hp := range reserved {
			delete(s.reservedPorts, hp)
		}
		delete(s.creating, req.ID)
		s.createMu.Unlock()
	}
	defer releaseReservation()

	profile := ProfileFor(req)
	if err := s.d.EnsureNetwork(ctx, profile.Network, req.CompetitionID); err != nil {
		return nil, false, &apiErr{502, "could not prepare the competition network"}
	}

	now := time.Now().UTC()
	expires := now.Add(time.Duration(req.TTLSeconds) * time.Second)
	var cid string
	var hostPorts []int
	for attempt := 0; attempt < 3; attempt++ {
		s.createMu.Lock()
		for _, hp := range reserved {
			delete(s.reservedPorts, hp)
		}
		reserved = reserved[:0]
		used := s.st.UsedHostPorts()
		for hp := range s.reservedPorts {
			used[hp] = true
		}
		hostPorts = hostPorts[:0]
		var portErr error
		for _, p := range req.Ports {
			hp, perr := s.freePort(req.Scope, p.Protocol, used)
			if perr != nil {
				portErr = perr
				break
			}
			used[hp] = true
			s.reservedPorts[hp] = true
			reserved = append(reserved, hp)
			hostPorts = append(hostPorts, hp)
		}
		s.createMu.Unlock()
		if portErr != nil {
			return nil, false, &apiErr{503, "no free ports are available"}
		}

		args := RunArgs(req, profile, hostPorts, expires, now)
		for i, a := range args {
			args[i] = strings.Replace(a, publishHostPlaceholder, s.cfg.PublishHost, 1)
		}
		cid, err = s.d.Run(ctx, args)
		if err == nil {
			break
		}
		if !strings.Contains(err.Error(), "port is already allocated") && !strings.Contains(err.Error(), "address already in use") {
			break
		}
		_ = s.d.Remove(ctx, containerName(req.ID))
	}
	if err != nil {
		_ = s.d.Remove(ctx, containerName(req.ID))
		s.createFailed.Add(1)
		s.st.AddEvent("create_failed", req.ID, req.CompetitionID, trimMsg(err.Error()))
		return nil, false, &apiErr{422, "the challenge container could not be started: " + trimMsg(err.Error())}
	}
	// a container that dies at once (bad image, non-root user that cannot start it) is reported, not handed out
	time.Sleep(1200 * time.Millisecond)
	if st, serr := s.d.State(ctx, containerName(req.ID)); serr != nil || st == nil || !st.Running {
		code := -1
		if st != nil {
			code = st.ExitCode
		}
		tail := s.d.LogTail(ctx, containerName(req.ID))
		_ = s.d.Remove(ctx, containerName(req.ID))
		s.createFailed.Add(1)
		s.st.AddEvent("create_failed", req.ID, req.CompetitionID, fmt.Sprintf("exited at start with code %d", code))
		msg := fmt.Sprintf("The challenge container stopped right after starting (exit code %d).", code)
		if tail != "" {
			msg += " Last output: " + tail
		}
		return nil, false, &apiErr{422, msg}
	}
	inst := &Instance{ID: req.ID, Scope: req.Scope, CompetitionID: req.CompetitionID, OwnerKey: req.OwnerKey, Image: req.Image, ContainerName: containerName(req.ID), Network: profile.Network,
		CreatedAt: now, ExpiresAt: expires, Status: "running", Profile: profile}
	_ = cid
	for i, p := range req.Ports {
		inst.Ports = append(inst.Ports, HostPort{Container: p.Container, Protocol: p.Protocol, Host: hostPorts[i]})
	}
	s.st.Put(inst)
	s.created.Add(1)
	s.st.AddEvent("created", inst.ID, inst.CompetitionID, "")
	return s.view(inst), true, nil
}

func (s *Service) freePort(scope, proto string, used map[int]bool) (int, error) {
	pMin, pMax := s.cfg.PortMin, s.cfg.PortMax
	if scope == "practice" && s.cfg.PracticePortMin >= 1024 && s.cfg.PracticePortMax > s.cfg.PracticePortMin {
		pMin, pMax = s.cfg.PracticePortMin, s.cfg.PracticePortMax
	}
	span := pMax - pMin + 1
	for tries := 0; tries < 200; tries++ {
		p := pMin + rand.Intn(span)
		if used[p] {
			continue
		}
		addr := fmt.Sprintf("%s:%d", s.cfg.PublishHost, p)
		if proto == "udp" {
			if c, err := net.ListenPacket("udp", addr); err == nil {
				c.Close()
				return p, nil
			}
			continue
		}
		if l, err := net.Listen("tcp", addr); err == nil {
			l.Close()
			return p, nil
		}
	}
	return 0, fmt.Errorf("no free port")
}

// Destroy removes the container and its volumes and records why. Idempotent.
func (s *Service) Destroy(ctx context.Context, id, reason string) (bool, error) {
	inst, ok := s.st.Get(id)
	if !ok {
		return false, nil
	}
	if inst.Status == "ended" {
		return false, nil
	}
	if err := s.d.Remove(ctx, inst.ContainerName); err != nil {
		return false, err
	}
	if st, err := s.d.State(ctx, inst.ContainerName); err != nil || st != nil {
		return false, fmt.Errorf("container %s is still present after removal", inst.ContainerName)
	}
	now := time.Now().UTC()
	s.st.Update(id, func(i *Instance) { i.Status, i.EndReason, i.EndedAt = "ended", reason, &now })
	kind := "removed"
	if reason == "expired" {
		kind = "expired"
	}
	s.st.AddEvent(kind, id, inst.CompetitionID, reason)
	return true, nil
}

func (s *Service) Renew(id string, ttlSeconds int) (*Instance, error) {
	if ttlSeconds < minTTL || ttlSeconds > s.cfg.MaxTTLSeconds {
		return nil, &apiErr{400, fmt.Sprintf("ttlSeconds must be between %d and %d", minTTL, s.cfg.MaxTTLSeconds)}
	}
	inst, ok := s.st.Get(id)
	if !ok {
		return nil, &apiErr{404, "no such instance"}
	}
	if inst.Status != "running" || !time.Now().Before(inst.ExpiresAt) {
		return nil, &apiErr{409, "the instance is not running"}
	}
	upd, _ := s.st.Update(id, func(i *Instance) {
		i.ExpiresAt = time.Now().UTC().Add(time.Duration(ttlSeconds) * time.Second)
		i.Renewals++
	})
	s.st.AddEvent("renewed", id, inst.CompetitionID, "")
	return s.view(upd), nil
}

// Reap enforces expiry, notices containers that exited or were killed, removes orphans (labelled containers nobody owns) and
// empty competition networks, and forgets old ended records.
func (s *Service) Reap(ctx context.Context) {
	now := time.Now().UTC()
	for _, inst := range s.st.List("", "", false) {
		if !now.Before(inst.ExpiresAt) {
			if ok, err := s.Destroy(ctx, inst.ID, "expired"); err != nil {
				s.reapErrors.Add(1)
			} else if ok {
				s.expired.Add(1)
			}
			continue
		}
		st, err := s.d.State(ctx, inst.ContainerName)
		if err != nil {
			s.reapErrors.Add(1)
			continue
		}
		switch {
		case st == nil:
			t := now
			s.st.Update(inst.ID, func(i *Instance) { i.Status, i.EndReason, i.EndedAt = "ended", "gone", &t })
			s.st.AddEvent("gone", inst.ID, inst.CompetitionID, "the container no longer exists")
			s.exited.Add(1)
		case !st.Running:
			reason, kind := "exited", "exited"
			if st.OOMKilled {
				reason, kind = "oom", "oom"
				s.oomKilled.Add(1)
			}
			code := st.ExitCode
			_ = s.d.Remove(ctx, inst.ContainerName)
			t := now
			s.st.Update(inst.ID, func(i *Instance) { i.Status, i.EndReason, i.ExitCode, i.EndedAt = "ended", reason, &code, &t })
			s.st.AddEvent(kind, inst.ID, inst.CompetitionID, fmt.Sprintf("exit code %d", code))
			s.exited.Add(1)
		}
	}

	s.createMu.Lock()
	inFlight := make(map[string]bool, len(s.creating))
	for id := range s.creating {
		inFlight[id] = true
	}
	s.createMu.Unlock()

	if managed, err := s.d.ListManaged(ctx); err == nil {
		for _, c := range managed {
			if inFlight[c.Instance] {
				continue
			}
			known, ok := s.st.Get(c.Instance)
			if !ok || known.Status != "running" {
				if s.d.Remove(ctx, c.Name) == nil {
					s.orphans.Add(1)
					s.st.AddEvent("orphan_removed", c.Instance, "", c.Name)
				}
			}
		}
	}
	if len(inFlight) == 0 {
		if nets, err := s.d.ManagedNetworks(ctx); err == nil {
			inUse := map[string]bool{}
			for _, i := range s.st.List("", "", false) {
				inUse[i.Network] = true
			}
			for _, n := range nets {
				if inUse[n] {
					continue
				}
				if empty, err := s.d.NetworkEmpty(ctx, n); err == nil && empty {
					_ = s.d.RemoveNetwork(ctx, n)
				}
			}
		}
	}
	s.enforceStorage(ctx)
	s.st.Prune(now)
	s.lastReap.Store(now.Unix())
}

func (s *Service) Metrics(ctx context.Context) map[string]any {
	running := s.st.List("", "", false)
	perComp := map[string]int{}
	var cpu float64
	var mem int
	for _, i := range running {
		perComp[i.CompetitionID]++
		cpu += i.Profile.CPU
		mem += i.Profile.MemoryMB
	}
	ver, derr := s.d.Version(ctx)
	return map[string]any{
		"dockerReachable": derr == nil, "dockerVersion": ver,
		"running": len(running), "byCompetition": perComp, "reservedCpu": cpu, "reservedMemoryMb": mem,
		"limits":   map[string]any{"maxInstances": s.cfg.MaxInstances, "maxPerCompetition": s.cfg.MaxPerCompetition, "maxTtlSeconds": s.cfg.MaxTTLSeconds},
		"counters": map[string]int64{"created": s.created.Load(), "createFailed": s.createFailed.Load(), "expired": s.expired.Load(), "exited": s.exited.Load(), "oomKilled": s.oomKilled.Load(), "orphansRemoved": s.orphans.Load(), "storageKilled": s.storageKilled.Load(), "reapErrors": s.reapErrors.Load()},
		"lastReap": time.Unix(s.lastReap.Load(), 0).UTC(), "egress": s.egress.last.Load(), "egressRequired": s.cfg.EgressRequire, "isolation": s.isoState(),
	}
}

// ---- writable-layer watchdog ----

// sizeToMB parses docker's "12.3MB (virtual 93.7MB)" into megabytes of writable data.
func sizeToMB(s string) float64 {
	s = strings.TrimSpace(s)
	if i := strings.Index(s, " "); i > 0 {
		s = s[:i]
	}
	// longest unit first: "MB" also ends in "B"
	for _, u := range []struct {
		unit string
		mb   float64
	}{{"TB", 1e12 / (1 << 20)}, {"GB", 1e9 / (1 << 20)}, {"MB", 1e6 / (1 << 20)}, {"kB", 1000.0 / (1 << 20)}, {"KB", 1000.0 / (1 << 20)}, {"B", 1.0 / (1 << 20)}} {
		if strings.HasSuffix(s, u.unit) {
			var v float64
			if _, err := fmt.Sscanf(strings.TrimSuffix(s, u.unit), "%g", &v); err == nil {
				return v * u.mb
			}
		}
	}
	return 0
}

// enforceStorage destroys instances whose writable layer outgrew its limit. Docker cannot cap an overlay layer on every host, so this is a
// polling control (the container can write until the next check); read-only containers have no writable layer and are skipped.
func (s *Service) enforceStorage(ctx context.Context) {
	limits := map[string]*Instance{}
	for _, i := range s.st.List("", "", false) {
		if i.Profile.WritableMB > 0 {
			c := i
			limits[i.ContainerName] = &c
		}
	}
	if len(limits) == 0 {
		return
	}
	sizes, err := s.d.WritableSizes(ctx)
	if err != nil {
		return
	}
	for name, inst := range limits {
		if mb, ok := sizes[name]; ok && mb > float64(inst.Profile.WritableMB) {
			if done, derr := s.Destroy(ctx, inst.ID, "storage_limit"); derr == nil && done {
				s.st.AddEvent("storage_limit", inst.ID, inst.CompetitionID, fmt.Sprintf("writable layer %.0f MB over the %d MB limit", mb, inst.Profile.WritableMB))
				s.storageKilled.Add(1)
			}
		}
	}
}
