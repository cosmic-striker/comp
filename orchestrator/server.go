package main

import (
	"context"
	"crypto/subtle"
	"encoding/json"
	"errors"
	"net/http"
	"strconv"
	"strings"
	"time"
)

type ctxKey string

const callerScopeKey ctxKey = "callerScope" // "all" | "competition" | "practice"

func callerScopeFromContext(ctx context.Context) string {
	if v, ok := ctx.Value(callerScopeKey).(string); ok && v != "" {
		return strings.ToLower(strings.TrimSpace(v))
	}
	return ""
}

func callerScope(r *http.Request) string {
	return callerScopeFromContext(r.Context())
}

func scopeAllowed(caller, target string) bool {
	caller = strings.ToLower(strings.TrimSpace(caller))
	if target == "" {
		target = "competition"
	}
	target = strings.ToLower(strings.TrimSpace(target))
	if caller == "" {
		return false
	}
	return caller == "all" || caller == target
}

func requireCallerScope(w http.ResponseWriter, r *http.Request, target string) bool {
	if !scopeAllowed(callerScope(r), target) {
		writeJSON(w, 403, map[string]string{"message": "credential is not authorized for this runtime scope"})
		return false
	}
	return true
}

// The internal API. Only the engine calls it, with a shared secret; it is bound to the loopback address unless configured otherwise.
// It never returns host paths, environment values or container logs of running instances.

func (s *Service) Handler(secret, previous string) http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /v1/health", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, 200, map[string]string{"status": "ok"})
	})
	auth := func(h http.HandlerFunc) http.HandlerFunc {
		return func(w http.ResponseWriter, r *http.Request) {
			got := strings.TrimPrefix(r.Header.Get("Authorization"), "Bearer ")
			okCurrent := subtle.ConstantTimeCompare([]byte(got), []byte(secret))
			okPrevious := 0
			if previous != "" { // during a rotation the old secret keeps working until it is removed from the configuration
				okPrevious = subtle.ConstantTimeCompare([]byte(got), []byte(previous))
			}
			okPractice := 0
			if s.cfg != nil && s.cfg.PracticeSecret != "" {
				okPractice = subtle.ConstantTimeCompare([]byte(got), []byte(s.cfg.PracticeSecret))
			}
			if okCurrent|okPrevious == 1 {
				scope := "all"
				if s.cfg != nil && s.cfg.PracticeSecret != "" {
					scope = "competition"
				}
				h(w, r.WithContext(context.WithValue(r.Context(), callerScopeKey, scope)))
				return
			}
			if okPractice == 1 {
				h(w, r.WithContext(context.WithValue(r.Context(), callerScopeKey, "practice")))
				return
			}
			writeJSON(w, 401, map[string]string{"message": "unauthorized"})
		}
	}
	mux.HandleFunc("POST /v1/instances", auth(s.handleCreate))
	mux.HandleFunc("GET /v1/instances", auth(s.handleList))
	mux.HandleFunc("GET /v1/instances/{id}", auth(s.handleGet))
	mux.HandleFunc("DELETE /v1/instances/{id}", auth(s.handleDelete))
	mux.HandleFunc("POST /v1/instances/{id}/renew", auth(s.handleRenew))
	mux.HandleFunc("GET /v1/instances/{id}/effective", auth(s.handleEffective))
	mux.HandleFunc("GET /v1/metrics", auth(func(w http.ResponseWriter, r *http.Request) {
		if !requireCallerScope(w, r, "competition") {
			return
		}
		writeJSON(w, 200, s.Metrics(r.Context()))
	}))
	mux.HandleFunc("GET /v1/egress", auth(func(w http.ResponseWriter, r *http.Request) {
		if !requireCallerScope(w, r, "competition") {
			return
		}
		writeJSON(w, 200, map[string]any{"required": s.cfg.EgressRequire, "last": s.egress.last.Load()})
	}))
	mux.HandleFunc("POST /v1/egress/probe", auth(func(w http.ResponseWriter, r *http.Request) {
		if !requireCallerScope(w, r, "competition") {
			return
		}
		writeJSON(w, 200, s.Probe(r.Context()))
	}))
	mux.HandleFunc("GET /v1/isolation", auth(func(w http.ResponseWriter, r *http.Request) {
		if !requireCallerScope(w, r, "competition") {
			return
		}
		writeJSON(w, 200, s.isoState())
	}))
	mux.HandleFunc("POST /v1/isolation/check", auth(func(w http.ResponseWriter, r *http.Request) {
		if !requireCallerScope(w, r, "competition") {
			return
		}
		writeJSON(w, 200, s.CheckIsolation(r.Context(), true))
	}))
	mux.HandleFunc("GET /v1/events", auth(s.handleEvents))
	mux.HandleFunc("POST /v1/reap", auth(func(w http.ResponseWriter, r *http.Request) {
		if !requireCallerScope(w, r, "competition") {
			return
		}
		s.Reap(r.Context())
		writeJSON(w, 200, map[string]string{"status": "ok"})
	}))
	return mux
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

func writeErr(w http.ResponseWriter, err error) {
	var ae *apiErr
	if errors.As(err, &ae) {
		writeJSON(w, ae.Status, map[string]string{"message": ae.Msg})
		return
	}
	writeJSON(w, 500, map[string]string{"message": "internal error"})
}

func (s *Service) handleCreate(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, 64<<10)
	dec := json.NewDecoder(r.Body)
	dec.DisallowUnknownFields() // an unknown field is a typo or an attempt to pass something we do not support: refuse it
	var req CreateRequest
	if err := dec.Decode(&req); err != nil {
		writeJSON(w, 400, map[string]string{"message": "invalid request body"})
		return
	}
	targetScope := strings.ToLower(strings.TrimSpace(req.Scope))
	if targetScope == "" {
		targetScope = "competition"
	}
	if !scopeAllowed(callerScope(r), targetScope) {
		writeJSON(w, 403, map[string]string{"message": "credential is not authorized for this runtime scope"})
		return
	}
	inst, created, err := s.Create(r.Context(), &req)
	if err != nil {
		writeErr(w, err)
		return
	}
	status := 200
	if created {
		status = 201
	}
	writeJSON(w, status, inst)
}

func (s *Service) handleGet(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	if !uuidRe.MatchString(id) {
		writeJSON(w, 404, map[string]string{"message": "no such instance"})
		return
	}
	i, ok := s.st.Get(id)
	if !ok {
		writeJSON(w, 404, map[string]string{"message": "no such instance"})
		return
	}
	if !scopeAllowed(callerScope(r), i.Scope) {
		writeJSON(w, 403, map[string]string{"message": "credential is not authorized for this runtime scope"})
		return
	}
	writeJSON(w, 200, s.view(i))
}

func (s *Service) handleList(w http.ResponseWriter, r *http.Request) {
	caller := callerScope(r)
	raw := s.st.List(r.URL.Query().Get("competitionId"), r.URL.Query().Get("ownerKey"), r.URL.Query().Get("includeEnded") == "true")
	list := make([]Instance, 0, len(raw))
	for _, item := range raw {
		if !scopeAllowed(caller, item.Scope) {
			continue
		}
		item.Host = s.cfg.PublicHost
		list = append(list, item)
	}
	writeJSON(w, 200, map[string]any{"instances": list})
}

func (s *Service) handleDelete(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	if !uuidRe.MatchString(id) {
		writeJSON(w, 404, map[string]string{"message": "no such instance"})
		return
	}
	if cur, ok := s.st.Get(id); ok && !scopeAllowed(callerScope(r), cur.Scope) {
		writeJSON(w, 403, map[string]string{"message": "credential is not authorized for this runtime scope"})
		return
	}
	reason := "terminated"
	if v := r.URL.Query().Get("reason"); v == "stopped" || v == "terminated" || v == "expired" {
		reason = v
	}
	removed, err := s.Destroy(r.Context(), id, reason)
	if err != nil {
		writeJSON(w, 502, map[string]string{"message": "the container could not be removed; it will be retried"})
		return
	}
	writeJSON(w, 200, map[string]bool{"removed": removed})
}

func (s *Service) handleRenew(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	var body struct {
		TTLSeconds int `json:"ttlSeconds"`
	}
	r.Body = http.MaxBytesReader(w, r.Body, 4<<10)
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || !uuidRe.MatchString(id) {
		writeJSON(w, 400, map[string]string{"message": "invalid request"})
		return
	}
	if cur, ok := s.st.Get(id); ok && !scopeAllowed(callerScope(r), cur.Scope) {
		writeJSON(w, 403, map[string]string{"message": "credential is not authorized for this runtime scope"})
		return
	}
	i, err := s.Renew(id, body.TTLSeconds)
	if err != nil {
		writeErr(w, err)
		return
	}
	writeJSON(w, 200, i)
}

func (s *Service) handleEffective(w http.ResponseWriter, r *http.Request) {
	i, ok := s.st.Get(r.PathValue("id"))
	if !ok || i.Status != "running" {
		writeJSON(w, 404, map[string]string{"message": "no such running instance"})
		return
	}
	if !scopeAllowed(callerScope(r), i.Scope) {
		writeJSON(w, 403, map[string]string{"message": "credential is not authorized for this runtime scope"})
		return
	}
	e, err := s.d.Effective(r.Context(), i.ContainerName)
	if err != nil {
		writeJSON(w, 502, map[string]string{"message": "could not inspect the container"})
		return
	}
	writeJSON(w, 200, e)
}

func (s *Service) handleEvents(w http.ResponseWriter, r *http.Request) {
	if !requireCallerScope(w, r, "competition") {
		return
	}
	since, _ := strconv.ParseInt(r.URL.Query().Get("since"), 10, 64)
	writeJSON(w, 200, map[string]any{"events": s.st.EventsSince(since)})
}

func serve(cfg *Config, h http.Handler) *http.Server {
	return &http.Server{
		Addr: cfg.Addr, Handler: h,
		ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 15 * time.Second, WriteTimeout: 6 * time.Minute, IdleTimeout: 60 * time.Second,
		MaxHeaderBytes: 16 << 10,
	}
}
