package main

import (
	"errors"
	"fmt"
	"regexp"
	"sort"
	"strings"
)

// Request validation. Everything that reaches a docker command line is validated here first: the orchestrator treats its callers'
// input as hostile (a mistake or a compromised caller must not be able to add flags, mounts, privileges or private images).

const (
	minCPU, maxCPU      = 0.1, 4.0
	minMem, maxMem      = 32, 4096
	minTmp, maxTmp      = 16, 1024
	minPids, maxPids    = 16, 1024
	minTTL              = 60
	maxPortsPerInstance = 8
	maxEnvVars          = 20
	maxEnvValueLen      = 1024
	defaultPids         = 128
	defaultTmpMB        = 64
	nonRootUser         = "65534:65534"
)

var (
	uuidRe      = regexp.MustCompile(`^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$`)
	ownerRe     = regexp.MustCompile(`^[A-Za-z0-9_-]{1,64}$`)
	envKeyRe    = regexp.MustCompile(`^[A-Z_][A-Z0-9_]{0,63}$`)
	hostRe      = regexp.MustCompile(`^[a-z0-9]([a-z0-9.-]{0,251}[a-z0-9])?$`)
	pathPart    = regexp.MustCompile(`^[a-z0-9]+(?:[._-][a-z0-9]+)*$`)
	tagRe       = regexp.MustCompile(`^[A-Za-z0-9_][A-Za-z0-9_.-]{0,127}$`)
	digestRe    = regexp.MustCompile(`^sha256:[a-f0-9]{64}$`)
	allowedCaps = map[string]bool{"NET_BIND_SERVICE": true, "CHOWN": true, "SETUID": true, "SETGID": true, "DAC_OVERRIDE": true, "FOWNER": true}
)

type PortSpec struct {
	Container int    `json:"container"`
	Protocol  string `json:"protocol"`
}

type CreateRequest struct {
	ID            string            `json:"id"`
	Scope         string            `json:"scope,omitempty"` // "competition" (default) | "practice"
	CompetitionID string            `json:"competitionId"`
	TenantID      string            `json:"tenantId,omitempty"`
	UserID        string            `json:"userId,omitempty"`
	ChallengeID   string            `json:"challengeId,omitempty"`
	OwnerKey      string            `json:"ownerKey"`
	Image         string            `json:"image"`
	Ports         []PortSpec        `json:"ports"`
	CPU           float64           `json:"cpu"`
	MemoryMB      int               `json:"memoryMb"`
	StorageMB     int               `json:"storageMb"`
	PidsLimit     int               `json:"pidsLimit"`
	TTLSeconds    int               `json:"ttlSeconds"`
	Env           map[string]string `json:"env"`
	RunAsRoot     bool              `json:"runAsRoot"`    // default false: the container runs as an unprivileged user
	ReadOnlyRoot  *bool             `json:"readOnlyRoot"` // default true
	CapAdd        []string          `json:"capAdd"`       // from a short allow-list; everything else is always dropped
	Command       []string          `json:"command"`      // optional: replaces the image\'s default command (data only, never parsed as options)
}

// ValidImage accepts public image references only: an optional registry host from the allow-list (Docker Hub when absent), a lower-case
// repository path, an optional tag and an optional sha256 digest. No credentials, no leading dash, no private or unknown registry.
func ValidImage(ref string, registries []string) error {
	if ref == "" || len(ref) > 255 {
		return errors.New("image is required (up to 255 characters)")
	}
	if strings.ContainsAny(ref, " \t\r\n\\\x00") || strings.HasPrefix(ref, "-") || strings.HasPrefix(ref, "/") || strings.Contains(ref, "..") {
		return errors.New("image reference is not valid")
	}
	name, digest := ref, ""
	if i := strings.Index(ref, "@"); i >= 0 {
		name, digest = ref[:i], ref[i+1:]
		if !digestRe.MatchString(digest) {
			return errors.New("image digest must be sha256:<64 hex>")
		}
	}
	tag := ""
	if i := strings.LastIndex(name, ":"); i >= 0 && !strings.Contains(name[i:], "/") {
		name, tag = name[:i], name[i+1:]
		if !tagRe.MatchString(tag) {
			return errors.New("image tag is not valid")
		}
	}
	parts := strings.Split(name, "/")
	registry := "docker.io"
	if len(parts) > 1 && (strings.ContainsAny(parts[0], ".:") || parts[0] == "localhost") {
		registry, parts = strings.ToLower(parts[0]), parts[1:]
		host := registry
		if i := strings.Index(host, ":"); i >= 0 {
			host = host[:i]
		}
		if !hostRe.MatchString(host) {
			return errors.New("image registry is not valid")
		}
		ok := false
		for _, a := range registries {
			if registry == a {
				ok = true
			}
		}
		if !ok {
			return fmt.Errorf("image registry %q is not on the public-registry allow-list", registry)
		}
	}
	if len(parts) == 0 || len(parts) > 6 {
		return errors.New("image repository is not valid")
	}
	for _, p := range parts {
		if !pathPart.MatchString(p) {
			return errors.New("image repository must be lower-case letters, digits and . _ -")
		}
	}
	if tag == "" && digest == "" {
		return errors.New("image needs a tag or a digest (latest is not assumed)")
	}
	return nil
}

// Normalize validates a create request and fills defaults. detected is the image's own EXPOSE list (used when no ports are given).
func (r *CreateRequest) Normalize(cfg *Config) error {
	r.Scope = strings.ToLower(strings.TrimSpace(r.Scope))
	if r.Scope == "" {
		r.Scope = "competition"
	}
	if r.Scope != "competition" && r.Scope != "practice" {
		return errors.New("scope must be competition or practice")
	}
	if !uuidRe.MatchString(r.ID) || !uuidRe.MatchString(r.CompetitionID) {
		return errors.New("id and competitionId must be UUIDs")
	}
	if !ownerRe.MatchString(r.OwnerKey) {
		return errors.New("ownerKey must be 1-64 letters, digits, _ or -")
	}
	if err := ValidImage(r.Image, cfg.Registries); err != nil {
		return err
	}
	if cfg.RequireDigest && !strings.Contains(r.Image, "@sha256:") {
		return errors.New("this orchestrator only runs images pinned by digest (name@sha256:...)")
	}
	if len(r.Ports) > maxPortsPerInstance {
		return fmt.Errorf("at most %d ports per instance", maxPortsPerInstance)
	}
	seen := map[string]bool{}
	for i := range r.Ports {
		p := &r.Ports[i]
		p.Protocol = strings.ToLower(p.Protocol)
		if p.Protocol == "" {
			p.Protocol = "tcp"
		}
		if p.Protocol != "tcp" && p.Protocol != "udp" {
			return errors.New("port protocol must be tcp or udp")
		}
		if p.Container < 1 || p.Container > 65535 {
			return errors.New("container port must be 1-65535")
		}
		key := fmt.Sprintf("%d/%s", p.Container, p.Protocol)
		if seen[key] {
			return errors.New("duplicate port " + key)
		}
		seen[key] = true
	}
	if r.CPU == 0 {
		r.CPU = 0.5
	}
	if r.CPU < minCPU || r.CPU > maxCPU {
		return fmt.Errorf("cpu must be between %.1f and %.0f cores", minCPU, maxCPU)
	}
	r.CPU = float64(int(r.CPU*100+0.5)) / 100
	if r.MemoryMB == 0 {
		r.MemoryMB = 256
	}
	if r.MemoryMB < minMem || r.MemoryMB > maxMem {
		return fmt.Errorf("memoryMb must be between %d and %d", minMem, maxMem)
	}
	if r.StorageMB == 0 {
		r.StorageMB = defaultTmpMB
	}
	if r.StorageMB < minTmp || r.StorageMB > maxTmp {
		return fmt.Errorf("storageMb must be between %d and %d", minTmp, maxTmp)
	}
	if r.PidsLimit == 0 {
		r.PidsLimit = defaultPids
	}
	if r.PidsLimit < minPids || r.PidsLimit > maxPids {
		return fmt.Errorf("pidsLimit must be between %d and %d", minPids, maxPids)
	}
	if r.TTLSeconds == 0 {
		r.TTLSeconds = 1800
	}
	if r.TTLSeconds < minTTL || r.TTLSeconds > cfg.MaxTTLSeconds {
		return fmt.Errorf("ttlSeconds must be between %d and %d", minTTL, cfg.MaxTTLSeconds)
	}
	if len(r.Env) > maxEnvVars {
		return fmt.Errorf("at most %d environment variables", maxEnvVars)
	}
	for k, v := range r.Env {
		if !envKeyRe.MatchString(k) || len(v) > maxEnvValueLen || strings.ContainsAny(v, "\x00\r\n") {
			return errors.New("environment variables need an upper-case name and a single-line value up to 1024 characters")
		}
	}
	if len(r.Command) > 16 {
		return errors.New("at most 16 command arguments")
	}
	for _, a := range r.Command {
		if len(a) > 512 || strings.ContainsRune(a, 0) {
			return errors.New("command arguments must be up to 512 characters without NUL")
		}
	}
	caps := map[string]bool{}
	for _, c := range r.CapAdd {
		c = strings.ToUpper(strings.TrimSpace(c))
		if !allowedCaps[c] {
			return fmt.Errorf("capability %q is not allowed", c)
		}
		caps[c] = true
	}
	r.CapAdd = r.CapAdd[:0]
	for c := range caps {
		r.CapAdd = append(r.CapAdd, c)
	}
	sort.Strings(r.CapAdd)
	return nil
}

func (r *CreateRequest) readOnly() bool { return r.ReadOnlyRoot == nil || *r.ReadOnlyRoot }
