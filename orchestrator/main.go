// Command exoquest-orchestrator is the only process that talks to the Docker daemon on behalf of the competition engine.
// Challenge containers are untrusted workloads: they are started with a hardened profile (see args.go), one network per competition,
// hard CPU/memory/process limits, a time to live, and are destroyed — container, writable layer and volumes — when they end.
package main

import (
	"context"
	"log"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"
)

func main() {
	cfg, err := LoadConfig()
	if err != nil {
		log.Fatalf("configuration: %v", err)
	}
	d := &Docker{bin: cfg.DockerBin}
	st := NewStore(cfg.StateFile)
	svc := NewService(cfg, d, st)

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	if v, err := d.Version(ctx); err != nil {
		log.Printf("warning: the Docker daemon is not reachable yet: %v", err)
	} else {
		log.Printf("Docker %s reachable", v)
	}
	// Start-up reconciliation: instances whose containers vanished while we were down are closed, expired ones destroyed, and
	// labelled containers we do not know are removed as orphans.
	svc.Reap(ctx)
	go func() { // isolation: apply the rule, prove it, and keep proving it (a Docker or VM restart can drop it)
		if cfg.Isolation == "off" {
			pc, cancel := context.WithTimeout(ctx, 10*time.Second)
			st := svc.CheckIsolation(pc, false)
			cancel()
			log.Printf("isolation: mode=%s (development) — %s", st.Mode, st.Error)
			return
		}
		full := true
		for {
			pc, cancel := context.WithTimeout(ctx, 3*time.Minute)
			st := svc.CheckIsolation(pc, full)
			cancel()
			log.Printf("isolation: mode=%s rule=%v test=%v reapplied=%d error=%q", st.Mode, st.RuleOK, st.TestOK, st.Reapplied, st.Error)
			full = time.Since(st.TestAt) > 10*time.Minute
			select {
			case <-ctx.Done():
				return
			case <-time.After(cfg.IsolationRecheck):
			}
		}
	}()
	if cfg.EgressRequire {
		go func() {
			for {
				pc, cancel := context.WithTimeout(ctx, 2*time.Minute)
				r := svc.Probe(pc)
				cancel()
				log.Printf("egress self-test: blocked=%v error=%q", r.Blocked, r.Error)
				select {
				case <-ctx.Done():
					return
				case <-time.After(10 * time.Minute):
				}
			}
		}()
	}

	go func() {
		t := time.NewTicker(cfg.ReaperInterval)
		defer t.Stop()
		for {
			select {
			case <-ctx.Done():
				return
			case <-t.C:
				svc.Reap(ctx)
			}
		}
	}()

	srv := serve(cfg, svc.Handler(cfg.Secret, cfg.SecretPrevious))
	go func() {
		<-ctx.Done()
		sc, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		_ = srv.Shutdown(sc) // running instances keep running: they are reconciled when we start again
	}()
	log.Printf("orchestrator listening on %s (ports %d-%d, publish %s)", cfg.Addr, cfg.PortMin, cfg.PortMax, cfg.PublishHost)
	if err := srv.ListenAndServe(); err != nil && err != http.ErrServerClosed {
		log.Fatal(err)
	}
}
