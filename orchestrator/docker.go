package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"os/exec"
	"strconv"
	"strings"
)

// Docker is a tiny wrapper around the docker CLI. The orchestrator only talks to
// the daemon through this type (never through a mounted socket API from other
// services).
type Docker struct {
	bin string
}

type containerState struct {
	Running    bool
	ExitCode   int
	OOMKilled  bool
}

type managedContainer struct {
	Name     string
	Instance string
}

func (d *Docker) binary() string {
	if d != nil && strings.TrimSpace(d.bin) != "" {
		return d.bin
	}
	return "docker"
}

func (d *Docker) exec(ctx context.Context, args ...string) (string, string, error) {
	cmd := exec.CommandContext(ctx, d.binary(), args...)
	var stdout, stderr bytes.Buffer
	cmd.Stdout = &stdout
	cmd.Stderr = &stderr
	err := cmd.Run()
	return strings.TrimSpace(stdout.String()), strings.TrimSpace(stderr.String()), err
}

func (d *Docker) must(ctx context.Context, args ...string) (string, error) {
	out, errOut, err := d.exec(ctx, args...)
	if err != nil {
		msg := errOut
		if msg == "" {
			msg = out
		}
		if msg == "" {
			msg = err.Error()
		}
		return "", errors.New(msg)
	}
	return out, nil
}

func (d *Docker) Version(ctx context.Context) (string, error) {
	return d.must(ctx, "version", "--format", "{{.Server.Version}}")
}

func (d *Docker) HasImage(ctx context.Context, image string) bool {
	_, _, err := d.exec(ctx, "image", "inspect", image)
	return err == nil
}

type imageInspect struct {
	Size   int64 `json:"Size"`
	Config struct {
		User         string              `json:"User"`
		ExposedPorts map[string]struct{} `json:"ExposedPorts"`
	} `json:"Config"`
}

func (d *Docker) ImageInfo(ctx context.Context, image string) ([]PortSpec, string, error) {
	if !d.HasImage(ctx, image) {
		if _, err := d.must(ctx, "pull", image); err != nil {
			return nil, "", fmt.Errorf("image pull failed: %w", err)
		}
	}
	out, err := d.must(ctx, "image", "inspect", image)
	if err != nil {
		return nil, "", err
	}
	var list []imageInspect
	if err := json.Unmarshal([]byte(out), &list); err != nil || len(list) == 0 {
		return nil, "", errors.New("could not inspect image")
	}
	info := list[0]
	ports := make([]PortSpec, 0, len(info.Config.ExposedPorts))
	for key := range info.Config.ExposedPorts {
		parts := strings.SplitN(key, "/", 2)
		num, err := strconv.Atoi(parts[0])
		if err != nil || num < 1 || num > 65535 {
			continue
		}
		proto := "tcp"
		if len(parts) == 2 && parts[1] != "" {
			proto = strings.ToLower(parts[1])
		}
		ports = append(ports, PortSpec{Container: num, Protocol: proto})
	}
	return ports, info.Config.User, nil
}

func (d *Docker) ImageSizeMB(ctx context.Context, image string) float64 {
	out, err := d.must(ctx, "image", "inspect", "--format", "{{.Size}}", image)
	if err != nil {
		return 0
	}
	n, err := strconv.ParseInt(strings.TrimSpace(out), 10, 64)
	if err != nil {
		return 0
	}
	return float64(n) / (1000 * 1000)
}

func (d *Docker) RemoveImage(ctx context.Context, image string) {
	_, _, _ = d.exec(ctx, "image", "rm", image)
}

func (d *Docker) EnsureNetwork(ctx context.Context, name, competitionID string) error {
	if _, _, err := d.exec(ctx, "network", "inspect", name); err == nil {
		return nil
	}
	_, err := d.must(ctx, "network", "create",
		"--driver", "bridge",
		"--label", "exoquest.managed=true",
		"--label", "exoquest.competition="+competitionID,
		"--opt", "com.docker.network.bridge.enable_icc=false",
		name,
	)
	return err
}

func (d *Docker) Run(ctx context.Context, args []string) (string, error) {
	return d.must(ctx, args...)
}

func (d *Docker) Remove(ctx context.Context, name string) error {
	_, errOut, err := d.exec(ctx, "rm", "-f", name)
	if err == nil {
		return nil
	}
	lower := strings.ToLower(errOut)
	if strings.Contains(lower, "no such container") || strings.Contains(lower, "not found") {
		return nil
	}
	if errOut != "" {
		return errors.New(errOut)
	}
	return err
}

type inspectState struct {
	Running   bool `json:"Running"`
	ExitCode  int  `json:"ExitCode"`
	OOMKilled bool `json:"OOMKilled"`
}

func (d *Docker) State(ctx context.Context, name string) (*containerState, error) {
	out, errOut, err := d.exec(ctx, "inspect", "--type", "container", "--format", "{{json .State}}", name)
	if err != nil {
		lower := strings.ToLower(errOut)
		if strings.Contains(lower, "no such") || strings.Contains(lower, "not found") {
			return nil, nil
		}
		if errOut != "" {
			return nil, errors.New(errOut)
		}
		return nil, err
	}
	var st inspectState
	if err := json.Unmarshal([]byte(out), &st); err != nil {
		return nil, fmt.Errorf("could not parse container state: %w", err)
	}
	return &containerState{Running: st.Running, ExitCode: st.ExitCode, OOMKilled: st.OOMKilled}, nil
}

func (d *Docker) LogTail(ctx context.Context, name string) string {
	out, errOut, err := d.exec(ctx, "logs", "--tail", "5", name)
	if err != nil && out == "" {
		out = errOut
	}
	out = strings.TrimSpace(out)
	if len(out) > 500 {
		out = out[len(out)-500:]
	}
	return out
}

func (d *Docker) ListManaged(ctx context.Context) ([]managedContainer, error) {
	out, err := d.must(ctx, "ps", "-a", "--filter", "label=exoquest.managed=true", "--format", `{{.Names}}|{{.Label "exoquest.instance"}}`)
	if err != nil {
		return nil, err
	}
	var list []managedContainer
	for _, line := range strings.Split(out, "\n") {
		line = strings.TrimSpace(line)
		if line == "" {
			continue
		}
		parts := strings.SplitN(line, "|", 2)
		if len(parts) != 2 {
			continue
		}
		list = append(list, managedContainer{Name: parts[0], Instance: parts[1]})
	}
	return list, nil
}

func (d *Docker) ManagedNetworks(ctx context.Context) ([]string, error) {
	out, err := d.must(ctx, "network", "ls", "--filter", "label=exoquest.managed=true", "--format", "{{.Name}}")
	if err != nil {
		return nil, err
	}
	var list []string
	for _, line := range strings.Split(out, "\n") {
		if line = strings.TrimSpace(line); line != "" {
			list = append(list, line)
		}
	}
	return list, nil
}

func (d *Docker) NetworkEmpty(ctx context.Context, name string) (bool, error) {
	out, err := d.must(ctx, "network", "inspect", "--format", "{{len .Containers}}", name)
	if err != nil {
		return false, err
	}
	n, err := strconv.Atoi(strings.TrimSpace(out))
	if err != nil {
		return false, err
	}
	return n == 0, nil
}

func (d *Docker) RemoveNetwork(ctx context.Context, name string) error {
	_, err := d.must(ctx, "network", "rm", name)
	return err
}

func (d *Docker) WritableSizes(ctx context.Context) (map[string]float64, error) {
	out, err := d.must(ctx, "ps", "--format", "{{.Names}}|{{.Size}}")
	if err != nil {
		return nil, err
	}
	sizes := map[string]float64{}
	for _, line := range strings.Split(out, "\n") {
		line = strings.TrimSpace(line)
		if line == "" {
			continue
		}
		parts := strings.SplitN(line, "|", 2)
		if len(parts) != 2 {
			continue
		}
		sizes[parts[0]] = sizeToMB(parts[1])
	}
	return sizes, nil
}

type inspectContainer struct {
	Config struct {
		Image string `json:"Image"`
		User  string `json:"User"`
	} `json:"Config"`
	HostConfig struct {
		ReadonlyRootfs bool     `json:"ReadonlyRootfs"`
		Memory         int64    `json:"Memory"`
		MemorySwap     int64    `json:"MemorySwap"`
		NanoCpus       int64    `json:"NanoCpus"`
		PidsLimit      *int64   `json:"PidsLimit"`
		NetworkMode    string   `json:"NetworkMode"`
		CapDrop        []string `json:"CapDrop"`
		CapAdd         []string `json:"CapAdd"`
		SecurityOpt    []string `json:"SecurityOpt"`
		Privileged     bool     `json:"Privileged"`
	} `json:"HostConfig"`
	State inspectState `json:"State"`
}

func (d *Docker) Effective(ctx context.Context, name string) (map[string]any, error) {
	out, err := d.must(ctx, "inspect", "--type", "container", name)
	if err != nil {
		return nil, err
	}
	var list []inspectContainer
	if err := json.Unmarshal([]byte(out), &list); err != nil || len(list) == 0 {
		return nil, errors.New("could not inspect container")
	}
	c := list[0]
	var pids int64
	if c.HostConfig.PidsLimit != nil {
		pids = *c.HostConfig.PidsLimit
	}
	return map[string]any{
		"image":          c.Config.Image,
		"user":           c.Config.User,
		"readOnlyRootfs": c.HostConfig.ReadonlyRootfs,
		"memoryBytes":    c.HostConfig.Memory,
		"memorySwap":     c.HostConfig.MemorySwap,
		"nanoCpus":       c.HostConfig.NanoCpus,
		"pidsLimit":      pids,
		"networkMode":    c.HostConfig.NetworkMode,
		"capDrop":        c.HostConfig.CapDrop,
		"capAdd":         c.HostConfig.CapAdd,
		"securityOpt":    c.HostConfig.SecurityOpt,
		"privileged":     c.HostConfig.Privileged,
		"running":        c.State.Running,
		"exitCode":       c.State.ExitCode,
		"oomKilled":      c.State.OOMKilled,
	}, nil
}
