package main

import (
	"fmt"
	"strconv"
	"time"
)

// Profile is the isolation a container actually got. It is stored and returned so staff can see what ran.
type Profile struct {
	User         string   `json:"user"` // "" = the image's own user (only when runAsRoot was requested)
	RunAsRoot    bool     `json:"runAsRoot"`
	ReadOnlyRoot bool     `json:"readOnlyRoot"`
	CapAdd       []string `json:"capAdd"`
	CPU          float64  `json:"cpu"`
	MemoryMB     int      `json:"memoryMb"`
	StorageMB    int      `json:"storageMb"`
	PidsLimit    int      `json:"pidsLimit"`
	Network      string   `json:"network"`
	WritableMB   int      `json:"writableLimitMb"` // limit for the writable layer (0 = read-only root, nothing to grow)
}

func networkName(competitionID string) string { return "exoq-" + competitionID[:8] }
func scopedNetworkName(scope, competitionID string) string {
	if scope == "practice" {
		return "exoq-prac-" + competitionID[:8]
	}
	return networkName(competitionID)
}
func containerName(id string) string { return "exoq-" + id }

// RunArgs builds the `docker run` argument list. It is the only place a container is configured, and it always applies the hardened
// baseline: every capability dropped (plus a short allow-list on request), no privilege escalation, a read-only root filesystem
// unless the challenge needs otherwise, bounded memory (no swap), CPU, processes and open files, a private IPC namespace, no
// mounts at all except a size-limited tmpfs, one network per competition with traffic between containers switched off, and no
// restart. Never added, whatever the request says: --privileged, host network, host PID/IPC, devices, volumes, the Docker socket.
func RunArgs(r *CreateRequest, p Profile, hostPorts []int, expires time.Time, now time.Time) []string {
	a := []string{
		"run", "-d",
		"--name", containerName(r.ID),
		"--hostname", "challenge",
		"--label", "exoquest.managed=true",
		"--label", "exoquest.scope=" + func() string {
			if r.Scope == "practice" {
				return "practice"
			}
			return "competition"
		}(),
		"--label", "exoquest.instance=" + r.ID,
		"--label", "exoquest.competition=" + r.CompetitionID,
		"--label", "exoquest.owner=" + r.OwnerKey,
		"--label", "exoquest.created=" + strconv.FormatInt(now.Unix(), 10),
		"--label", "exoquest.expires=" + strconv.FormatInt(expires.Unix(), 10),
		"--label", "exo.managed=true",
		"--label", "exo.runtime=" + func() string {
			if r.Scope == "practice" {
				return "practice"
			}
			return "competition"
		}(),
		"--label", "exo.instance_id=" + r.ID,
		"--label", "exo.competition_id=" + r.CompetitionID,
		"--label", "exo.expires_at=" + expires.UTC().Format(time.RFC3339),
		"--network", p.Network,
		"--cap-drop", "ALL",
	}
	for _, c := range p.CapAdd {
		a = append(a, "--cap-add", c)
	}
	if r.TenantID != "" {
		a = append(a, "--label", "exo.tenant_id="+r.TenantID)
	}
	if r.UserID != "" {
		a = append(a, "--label", "exo.user_id="+r.UserID)
	}
	if r.ChallengeID != "" {
		a = append(a, "--label", "exo.challenge_id="+r.ChallengeID)
	}
	a = append(a,
		"--security-opt", "no-new-privileges:true",
		"--pids-limit", strconv.Itoa(p.PidsLimit),
		"--memory", fmt.Sprintf("%dm", p.MemoryMB),
		"--memory-swap", fmt.Sprintf("%dm", p.MemoryMB),
		"--cpus", strconv.FormatFloat(p.CPU, 'f', 2, 64),
		"--ulimit", "nofile=1024:2048",
		"--ulimit", "core=0",
		"--ipc", "private",
		"--restart", "no",
		"--stop-timeout", "5",
		"--log-driver", "json-file", "--log-opt", "max-size=1m", "--log-opt", "max-file=1",
		"--tmpfs", fmt.Sprintf("/tmp:rw,noexec,nosuid,nodev,size=%dm", p.StorageMB),
	)
	if p.ReadOnlyRoot {
		a = append(a, "--read-only")
	}
	if p.User != "" {
		a = append(a, "--user", p.User)
	}
	for i, hp := range hostPorts {
		pt := r.Ports[i]
		a = append(a, "-p", fmt.Sprintf("%s:%d:%d/%s", publishHostPlaceholder, hp, pt.Container, pt.Protocol))
	}
	for _, k := range sortedKeys(r.Env) {
		a = append(a, "-e", k+"="+r.Env[k])
	}
	// the image reference is validated (no leading dash), so it cannot be read as an option; everything after it is the container command
	a = append(a, r.Image)
	return append(a, r.Command...)
}

// publishHostPlaceholder is replaced by the configured publish address when the command is run (kept out of RunArgs so it is pure).
const publishHostPlaceholder = "{publish}"

func sortedKeys(m map[string]string) []string {
	keys := make([]string, 0, len(m))
	for k := range m {
		keys = append(keys, k)
	}
	for i := 1; i < len(keys); i++ {
		for j := i; j > 0 && keys[j] < keys[j-1]; j-- {
			keys[j], keys[j-1] = keys[j-1], keys[j]
		}
	}
	return keys
}

// ProfileFor derives the isolation profile from a validated request.
func ProfileFor(r *CreateRequest) Profile {
	p := Profile{
		RunAsRoot: r.RunAsRoot, ReadOnlyRoot: r.readOnly(), CapAdd: append([]string{}, r.CapAdd...),
		CPU: r.CPU, MemoryMB: r.MemoryMB, StorageMB: r.StorageMB, PidsLimit: r.PidsLimit, Network: scopedNetworkName(r.Scope, r.CompetitionID),
	}
	if !r.readOnly() {
		p.WritableMB = r.StorageMB
		if p.WritableMB < 64 {
			p.WritableMB = 64
		}
	}
	// NET_BIND_SERVICE is needed to listen below 1024 as an unprivileged user; add it automatically when a port needs it
	if !r.RunAsRoot {
		p.User = nonRootUser
		for _, pt := range r.Ports {
			if pt.Container < 1024 {
				p.CapAdd = addCap(p.CapAdd, "NET_BIND_SERVICE")
			}
		}
	}
	return p
}

func addCap(list []string, c string) []string {
	for _, x := range list {
		if x == c {
			return list
		}
	}
	list = append(list, c)
	for i := 1; i < len(list); i++ {
		for j := i; j > 0 && list[j] < list[j-1]; j-- {
			list[j], list[j-1] = list[j-1], list[j]
		}
	}
	return list
}
