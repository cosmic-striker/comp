package main

import (
	"strings"
	"testing"
	"time"
)

func TestRunArgsAppliesHardenedBaseline(t *testing.T) {
	req := testRequest()
	req.Normalize(testConfig())
	profile := ProfileFor(req)
	args := strings.Join(RunArgs(req, profile, []int{20000}, time.Now().Add(time.Hour), time.Now()), " ")
	for _, want := range []string{"--cap-drop ALL", "--security-opt no-new-privileges:true", "--read-only", "--ipc private", "--restart no", "--pids-limit 128"} {
		if !strings.Contains(args, want) {
			t.Fatalf("expected %q in args: %s", want, args)
		}
	}
	if strings.Contains(args, "--privileged") {
		t.Fatalf("args must never include --privileged: %s", args)
	}
}

func TestRunArgsIncludesPublishPlaceholderPort(t *testing.T) {
	req := testRequest()
	req.Normalize(testConfig())
	profile := ProfileFor(req)
	args := RunArgs(req, profile, []int{21000}, time.Now().Add(time.Hour), time.Now())
	if !containsSequence(args, "-p", "{publish}:21000:80/tcp") {
		t.Fatalf("expected publish placeholder port mapping in args: %v", args)
	}
}

func TestRunArgsIncludesSortedEnvVars(t *testing.T) {
	req := testRequest()
	req.Env = map[string]string{"ZKEY": "z", "AKEY": "a"}
	req.Normalize(testConfig())
	profile := ProfileFor(req)
	args := RunArgs(req, profile, []int{21000}, time.Now().Add(time.Hour), time.Now())
	joined := strings.Join(args, " ")
	if strings.Index(joined, "-e AKEY=a") > strings.Index(joined, "-e ZKEY=z") || strings.Index(joined, "-e AKEY=a") < 0 {
		t.Fatalf("expected sorted env vars in args: %v", args)
	}
}

func TestRunArgsPlacesCommandAfterImage(t *testing.T) {
	req := testRequest()
	req.Command = []string{"sh", "-c", "echo hi"}
	req.Normalize(testConfig())
	profile := ProfileFor(req)
	args := RunArgs(req, profile, []int{21000}, time.Now().Add(time.Hour), time.Now())
	imageIdx := indexOf(args, "nginx:1.25")
	if imageIdx < 0 || imageIdx+3 >= len(args) || args[imageIdx+1] != "sh" {
		t.Fatalf("expected command after image, got %v", args)
	}
}

func TestProfileForDefaultsToNonRootReadOnly(t *testing.T) {
	req := testRequest()
	req.Normalize(testConfig())
	p := ProfileFor(req)
	if p.User != nonRootUser || !p.ReadOnlyRoot || p.WritableMB != 0 {
		t.Fatalf("unexpected default profile: %+v", p)
	}
}

func TestProfileForAddsNetBindCapForLowPort(t *testing.T) {
	req := testRequest()
	req.Ports = []PortSpec{{Container: 80, Protocol: "tcp"}}
	req.Normalize(testConfig())
	p := ProfileFor(req)
	if !containsString(p.CapAdd, "NET_BIND_SERVICE") {
		t.Fatalf("expected NET_BIND_SERVICE, got %v", p.CapAdd)
	}
}

func TestProfileForWritableLayerHasMinimum64MB(t *testing.T) {
	f := false
	req := testRequest()
	req.ReadOnlyRoot = &f
	req.StorageMB = 16
	req.Normalize(testConfig())
	p := ProfileFor(req)
	if p.WritableMB != 64 {
		t.Fatalf("expected WritableMB 64, got %d", p.WritableMB)
	}
}

func TestProfileForRunAsRootKeepsEmptyUser(t *testing.T) {
	req := testRequest()
	req.RunAsRoot = true
	req.Normalize(testConfig())
	p := ProfileFor(req)
	if p.User != "" || !p.RunAsRoot {
		t.Fatalf("unexpected root profile: %+v", p)
	}
}

func TestSortedKeysSortsAscending(t *testing.T) {
	got := sortedKeys(map[string]string{"b": "2", "a": "1", "c": "3"})
	if strings.Join(got, ",") != "a,b,c" {
		t.Fatalf("unexpected key order: %v", got)
	}
}

func TestAddCapAddsMissingCapabilityAndSorts(t *testing.T) {
	got := addCap([]string{"CHOWN"}, "NET_BIND_SERVICE")
	if strings.Join(got, ",") != "CHOWN,NET_BIND_SERVICE" {
		t.Fatalf("unexpected caps: %v", got)
	}
}

func TestAddCapDoesNotDuplicateExistingCapability(t *testing.T) {
	got := addCap([]string{"CHOWN", "SETUID"}, "CHOWN")
	if len(got) != 2 || strings.Join(got, ",") != "CHOWN,SETUID" {
		t.Fatalf("unexpected caps: %v", got)
	}
}

func TestScopedNetworkNameUsesPracticePrefix(t *testing.T) {
	if got := scopedNetworkName("practice", "abcdefgh-1234"); got != "exoq-prac-abcdefgh" {
		t.Fatalf("unexpected practice network name %q", got)
	}
}

func TestScopedNetworkNameUsesCompetitionPrefix(t *testing.T) {
	if got := scopedNetworkName("competition", "abcdefgh-1234"); got != "exoq-abcdefgh" {
		t.Fatalf("unexpected competition network name %q", got)
	}
}

func TestContainerNamePrefixesID(t *testing.T) {
	if got := containerName("id-1"); got != "exoq-id-1" {
		t.Fatalf("unexpected container name %q", got)
	}
}

func containsSequence(args []string, parts ...string) bool {
	for i := 0; i <= len(args)-len(parts); i++ {
		match := true
		for j := range parts {
			if args[i+j] != parts[j] {
				match = false
				break
			}
		}
		if match {
			return true
		}
	}
	return false
}

func containsString(list []string, want string) bool {
	for _, v := range list {
		if v == want {
			return true
		}
	}
	return false
}

func indexOf(list []string, want string) int {
	for i, v := range list {
		if v == want {
			return i
		}
	}
	return -1
}
