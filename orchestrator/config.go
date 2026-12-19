package main

import (
	"bufio"
	"errors"
	"fmt"
	"os"
	"strconv"
	"strings"
	"time"
)

func loadDotEnvFiles(paths ...string) {
	for _, p := range paths {
		f, err := os.Open(p)
		if err != nil {
			continue
		}
		sc := bufio.NewScanner(f)
		for sc.Scan() {
			line := strings.TrimSpace(sc.Text())
			if line == "" || strings.HasPrefix(line, "#") {
				continue
			}
			k, v, ok := strings.Cut(line, "=")
			if !ok {
				continue
			}
			k = strings.TrimSpace(k)
			v = strings.Trim(strings.TrimSpace(v), `"'`)
			if k != "" && os.Getenv(k) == "" {
				_ = os.Setenv(k, v)
			}
		}
		_ = f.Close()
	}
}

// Config is read from the environment. Nothing here has a default for the shared secret: the service refuses to start without one.
type Config struct {
	Addr                   string
	Secret                 string
	PracticeSecret         string // optional dedicated secret scoped strictly to "practice" instances
	PublishHost            string // address challenge ports are published on (127.0.0.1 unless a front proxy or firewall protects the host)
	PublicHost             string // host name players are told to connect to
	PortMin, PortMax       int
	PracticePortMin        int
	PracticePortMax        int
	Registries             []string
	DockerBin         string
	ReaperInterval    time.Duration
	MaxTTLSeconds          int
	MaxInstances           int
	MaxPerCompetition      int
	MaxPracticeInstances   int
	CompetitionConcurrency int
	PracticeConcurrency    int
	StateFile              string
	EgressRequire     bool   // refuse to start instances unless the egress self-test shows outbound and host access blocked
	ProbeImage        string // small image used by the egress self-test
	MaxImageMB        int    // images larger than this are refused (and removed again if this request pulled them)
	RequireDigest     bool   // only image references pinned by @sha256 digest are accepted
	SecretPrevious    string // the secret being rotated out: still accepted until it is removed from the configuration
	Isolation         string // "enforce" (default): competitions are isolated from each other or no instance starts; "off": development only
	FirewallBase      string // base image of the helper that applies the isolation rule (only the iptables package is added)
	IsolationRecheck  time.Duration
}

func envOr(name, def string) string {
	if v := strings.TrimSpace(os.Getenv(name)); v != "" {
		return v
	}
	return def
}

func envInt(name string, def int) (int, error) {
	v := strings.TrimSpace(os.Getenv(name))
	if v == "" {
		return def, nil
	}
	n, err := strconv.Atoi(v)
	if err != nil || n <= 0 {
		return 0, fmt.Errorf("%s must be a positive integer", name)
	}
	return n, nil
}

// readSecret reads a secret from a file when <name>_FILE is set (so it never appears in the process environment or command line), else from the variable.
func readSecret(name, fileName string) string {
	if p := strings.TrimSpace(os.Getenv(fileName)); p != "" {
		if b, err := os.ReadFile(p); err == nil {
			return strings.TrimSpace(string(b))
		}
		return ""
	}
	return os.Getenv(name)
}

func LoadConfig() (*Config, error) {
	loadDotEnvFiles(".env.local", ".env")
	c := &Config{
		Addr:           envOr("ORCH_ADDR", "127.0.0.1:5007"),
		Secret:         readSecret("ORCH_SECRET", "ORCH_SECRET_FILE"),
		PracticeSecret: readSecret("ORCH_PRACTICE_SECRET", "ORCH_PRACTICE_SECRET_FILE"),
		SecretPrevious: readSecret("ORCH_SECRET_PREVIOUS", "ORCH_SECRET_PREVIOUS_FILE"),
		RequireDigest:  strings.EqualFold(os.Getenv("ORCH_REQUIRE_DIGEST"), "true"),
		PublishHost:    envOr("ORCH_PUBLISH_HOST", "127.0.0.1"),
		DockerBin:      envOr("DOCKER_BIN", "docker"),
		StateFile:      envOr("ORCH_STATE_FILE", "data/state.json"),
		ProbeImage:     envOr("ORCH_PROBE_IMAGE", "busybox:1.36"),
		EgressRequire:  strings.EqualFold(os.Getenv("ORCH_EGRESS"), "require"),
		Isolation:      strings.ToLower(envOr("ORCH_ISOLATION", "enforce")),
		FirewallBase:   envOr("ORCH_FIREWALL_BASE", "alpine:3.20"),
	}
	c.PublicHost = envOr("ORCH_PUBLIC_HOST", c.PublishHost)
	if len(c.Secret) < 32 {
		return nil, errors.New("ORCH_SECRET must be set to a random value of at least 32 characters")
	}
	rng := strings.SplitN(envOr("ORCH_PORT_RANGE", "20000-29999"), "-", 2)
	if len(rng) != 2 {
		return nil, errors.New("ORCH_PORT_RANGE must look like 20000-29999")
	}
	var err error
	if c.PortMin, err = strconv.Atoi(rng[0]); err != nil {
		return nil, errors.New("ORCH_PORT_RANGE is not valid")
	}
	if c.PortMax, err = strconv.Atoi(rng[1]); err != nil || c.PortMin < 1024 || c.PortMax > 65535 || c.PortMin >= c.PortMax {
		return nil, errors.New("ORCH_PORT_RANGE must be within 1024-65535, low to high")
	}
	prng := strings.SplitN(envOr("ORCH_PRACTICE_PORT_RANGE", "30000-39999"), "-", 2)
	if len(prng) != 2 {
		return nil, errors.New("ORCH_PRACTICE_PORT_RANGE must look like 30000-39999")
	}
	if c.PracticePortMin, err = strconv.Atoi(prng[0]); err != nil {
		return nil, errors.New("ORCH_PRACTICE_PORT_RANGE is not valid")
	}
	if c.PracticePortMax, err = strconv.Atoi(prng[1]); err != nil || c.PracticePortMin < 1024 || c.PracticePortMax > 65535 || c.PracticePortMin >= c.PracticePortMax {
		return nil, errors.New("ORCH_PRACTICE_PORT_RANGE must be within 1024-65535, low to high")
	}
	if c.PracticeSecret != "" && len(c.PracticeSecret) < 32 {
		return nil, errors.New("ORCH_PRACTICE_SECRET must be at least 32 characters")
	}
	for _, r := range strings.Split(envOr("ORCH_REGISTRIES", "docker.io,ghcr.io,quay.io,gcr.io,mcr.microsoft.com,public.ecr.aws"), ",") {
		if r = strings.ToLower(strings.TrimSpace(r)); r != "" {
			c.Registries = append(c.Registries, r)
		}
	}
	if c.SecretPrevious != "" && len(c.SecretPrevious) < 32 {
		return nil, errors.New("ORCH_SECRET_PREVIOUS must be at least 32 characters")
	}
	if c.MaxImageMB, err = envInt("ORCH_MAX_IMAGE_MB", 1024); err != nil {
		return nil, err
	}
	secs, err := envInt("ORCH_REAPER_SECONDS", 10)
	if err != nil {
		return nil, err
	}
	c.ReaperInterval = time.Duration(secs) * time.Second
	if c.Isolation != "enforce" && c.Isolation != "off" {
		return nil, errors.New("ORCH_ISOLATION must be enforce or off")
	}
	iso, err := envInt("ORCH_ISOLATION_RECHECK_SECONDS", 15)
	if err != nil || iso < 2 {
		return nil, errors.New("ORCH_ISOLATION_RECHECK_SECONDS must be a number of at least 2")
	}
	c.IsolationRecheck = time.Duration(iso) * time.Second
	if c.MaxTTLSeconds, err = envInt("ORCH_MAX_TTL_SECONDS", 14400); err != nil {
		return nil, err
	}
	if c.MaxInstances, err = envInt("ORCH_MAX_INSTANCES", 200); err != nil {
		return nil, err
	}
	if c.MaxPerCompetition, err = envInt("ORCH_MAX_PER_COMPETITION", 100); err != nil {
		return nil, err
	}
	if c.MaxPracticeInstances, err = envInt("ORCH_MAX_PRACTICE", 60); err != nil {
		return nil, err
	}
	if c.CompetitionConcurrency, err = envInt("ORCH_COMP_CONCURRENCY", 16); err != nil {
		return nil, err
	}
	if c.PracticeConcurrency, err = envInt("ORCH_PRAC_CONCURRENCY", 8); err != nil {
		return nil, err
	}
	return c, nil
}
