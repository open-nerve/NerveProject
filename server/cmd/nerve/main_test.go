package main

import (
	"bytes"
	"context"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/open-nerve/NerveProject/server/internal/platform/buildinfo"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
)

func execute(ctx context.Context, environ []string, args ...string) (code int, stdout, stderr string) {
	return executeWithInput(ctx, environ, "", args...)
}

// executeWithInput runs a command line with input on its standard input.
func executeWithInput(ctx context.Context, environ []string, input string, args ...string) (code int, stdout, stderr string) {
	var out, errOut bytes.Buffer
	code = run(ctx, args, environ, strings.NewReader(input), &out, &errOut)
	return code, out.String(), errOut.String()
}

func TestVersion(t *testing.T) {
	code, stdout, _ := execute(context.Background(), nil, "version")

	want := "nerve " + buildinfo.Get().Version + " commit="
	if code != 0 || !strings.HasPrefix(stdout, want) {
		t.Errorf("nerve version = %d %q, want 0 and a line starting with %q", code, stdout, want)
	}
}

func TestUnknownCommandFails(t *testing.T) {
	code, _, stderr := execute(context.Background(), nil, "bogus")

	if code != 1 || !strings.Contains(stderr, `nerve: unknown command "bogus"`) {
		t.Errorf("nerve bogus = %d %q, want 1 and an unknown command error", code, stderr)
	}
}

func TestUnknownMigrateSubcommandFails(t *testing.T) {
	code, _, stderr := execute(context.Background(), nil, "migrate", "upp")

	if code != 1 || !strings.Contains(stderr, `nerve: unknown command "upp" for "nerve migrate"`) {
		t.Errorf("nerve migrate upp = %d %q, want 1 and an unknown command error", code, stderr)
	}
}

func TestBareMigratePrintsHelp(t *testing.T) {
	code, stdout, stderr := execute(context.Background(), nil, "migrate")

	if code != 0 || !strings.Contains(stdout, "Available Commands:") || stderr != "" {
		t.Errorf("nerve migrate = %d, stdout %q, stderr %q; want 0 and the help", code, stdout, stderr)
	}
}

func TestInvalidConfigurationIsReported(t *testing.T) {
	t.Run("required database", func(t *testing.T) {
		code, _, stderr := execute(t.Context(), []string{"NERVE_ENV=test"}, "migrate", "status")
		if code != 1 || !strings.Contains(stderr, "database.url: is required") {
			t.Errorf("nerve migrate status = %d %q, want 1 and the invalid key", code, stderr)
		}
	})
	for _, args := range [][]string{
		{"serve"}, {"migrate", "status"}, {"users", "activate", "--email", "fixture@example.test"},
		{"workspaces", "create", "--slug", "fixture", "--name", "Fixture", "--admin-email", "fixture@example.test"},
	} {
		t.Run("outbound test-only/"+args[0], func(t *testing.T) {
			ctx, cancel := context.WithTimeout(t.Context(), time.Second)
			defer cancel()
			code, stdout, stderr := execute(ctx, []string{
				"NERVE_ENV=prod", "NERVE_DATABASE__URL=postgres://127.0.0.1:1/unused",
				"NERVE_AUTH__JWT__PRIVATE_KEY_FILE=/unused/key", "NERVE_OUTBOUND__ALLOW_CIDRS=127.0.0.1/32",
			}, args...)
			if code != 1 || stdout != "" || !strings.Contains(stderr, "outbound.allow_cidrs: must be empty outside test") {
				t.Fatalf("nerve %v = %d, stdout %q, stderr %q; want configuration rejection", args, code, stdout, stderr)
			}
		})
	}
}

func TestMigrateStatus(t *testing.T) {
	environ := []string{"NERVE_ENV=test", "NERVE_DATABASE__URL=" + pgtest.NewDatabase(t)}

	code, stdout, stderr := execute(context.Background(), environ, "migrate", "status")

	// The production set is empty in M0 and grows from M2 on: accept both outputs.
	if code != 0 || (stdout != "no migrations\n" && !strings.HasPrefix(stdout, "VERSION ")) {
		t.Errorf("nerve migrate status = %d %q (stderr %q), want 0 and \"no migrations\" or the status table", code, stdout, stderr)
	}
}

// In prod migrate down says what it would delete and what to do instead, and
// rolls nothing back until --destroy-data says the loss is meant. Elsewhere it
// asks nothing.
func TestMigrateDownInProdNeedsDestroyData(t *testing.T) {
	database := func(env string) []string {
		return []string{"NERVE_ENV=" + env, "NERVE_AUTH__JWT__PRIVATE_KEY_FILE=/unused/key", "NERVE_DATABASE__URL=" + pgtest.NewDatabase(t)}
	}
	// applied is the newest migration environ's database has.
	applied := func(environ []string) string {
		code, stdout, stderr := execute(t.Context(), environ, "migrate", "status")
		var source string
		for line := range strings.Lines(stdout) {
			if fields := strings.Fields(line); len(fields) == 4 && fields[1] == "applied" {
				source = fields[3]
			}
		}
		if code != 0 || source == "" {
			t.Fatalf("nerve migrate status = %d %q (stderr %q), want applied migrations", code, stdout, stderr)
		}
		return source
	}

	prod := database("prod")
	newest := applied(prod)
	code, stdout, stderr := execute(t.Context(), prod, "migrate", "down")
	if code != 1 || stdout != "" || applied(prod) != newest {
		t.Errorf("nerve migrate down in prod = %d %q, and %s is the newest migration left; want 1 and %s", code, stdout, applied(prod), newest)
	}
	for _, want := range []string{newest, "with all the data in them", "restore the backup", "--destroy-data"} {
		if !strings.Contains(stderr, want) {
			t.Errorf("nerve migrate down in prod says %q, want it to say %q", stderr, want)
		}
	}
	for _, tt := range []struct {
		environ []string
		args    []string
	}{
		{prod, []string{"migrate", "down", "--destroy-data"}},
		{database("dev"), []string{"migrate", "down"}},
	} {
		code, stdout, stderr := execute(t.Context(), tt.environ, tt.args...)
		if code != 0 || stdout != "rolled back "+newest+"\n" || applied(tt.environ) == newest {
			t.Errorf("%s: nerve %v = %d %q (stderr %q), want 0 and %s rolled back", tt.environ[0], tt.args, code, stdout, stderr, newest)
		}
	}
}

// nerve serve runs the API and the jobs until it is cancelled, then stops in
// the order of M2 design 3.15: HTTP, the jobs, the pool.
func TestServeUntilCancelled(t *testing.T) {
	addrFile := filepath.Join(t.TempDir(), "addr")
	url := pgtest.NewDatabase(t)
	pool, err := pgxpool.New(context.Background(), url)
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	environ := []string{
		"NERVE_ENV=test",
		"NERVE_DATABASE__URL=" + url,
		"NERVE_SERVER__ADDR=127.0.0.1:0",
		"NERVE_SERVER__ADDR_FILE=" + addrFile,
		"NERVE_LOG__LEVEL=info",
	}
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	type result struct {
		code   int
		stderr string
	}
	done := make(chan result, 1)
	go func() {
		code, _, stderr := execute(ctx, environ, "serve")
		done <- result{code, stderr}
	}()

	client := &http.Client{Timeout: time.Second}
	var addr string
	ready, worked := false, false
	for deadline := time.Now().Add(15 * time.Second); (!ready || !worked) && time.Now().Before(deadline); time.Sleep(20 * time.Millisecond) {
		if listening, err := os.ReadFile(addrFile); err != nil {
			continue
		} else {
			addr = string(listening)
		}
		if resp, err := client.Get("http://" + addr + "/readyz"); err == nil {
			_ = resp.Body.Close()
			ready = resp.StatusCode == http.StatusOK
		}
		// The jobs run: the session cleanup ran when nerve started.
		_ = pool.QueryRow(context.Background(), "SELECT EXISTS (SELECT 1 FROM river_job WHERE state = 'completed')").Scan(&worked)
	}
	// nerve healthcheck, on the same configuration but for the port, finds it
	// ready (M8 P7a spec §2.5).
	healthCode, _, healthStderr := execute(context.Background(), append(environ, "NERVE_SERVER__ADDR="+addr), "healthcheck")
	cancel()
	r := <-done

	if !ready || !worked {
		t.Fatalf("nerve serve never became ready (%v) or never worked a job (%v); stderr:\n%s", ready, worked, r.stderr)
	}
	if healthCode != 0 {
		t.Errorf("nerve healthcheck on the ready server = %d %q, want 0", healthCode, healthStderr)
	}
	if r.code != 0 {
		t.Errorf("nerve serve exit code = %d, want 0; stderr:\n%s", r.code, r.stderr)
	}
	for _, want := range []string{"configuration loaded", "config.database.url=xxxxx", "database pool created"} {
		if !strings.Contains(r.stderr, want) {
			t.Errorf("stderr lacks %q:\n%s", want, r.stderr)
		}
	}
	last := -1
	for _, step := range []string{`msg="http server stopped"`, `msg="jobs stopped"`, `msg="database pool closed"`} {
		at := strings.Index(r.stderr, step)
		if at <= last {
			t.Errorf("stderr has %s at %d, want it after the step before (at %d):\n%s", step, at, last, r.stderr)
		}
		last = at
	}
}

// nerve healthcheck exits 1 when nothing listens at the configured address
// (M8 P7a spec §2.5).
func TestHealthcheckNotReady(t *testing.T) {
	code, stdout, stderr := execute(t.Context(), []string{
		"NERVE_ENV=test", "NERVE_DATABASE__URL=postgres://127.0.0.1:1/unused", "NERVE_SERVER__ADDR=127.0.0.1:1",
	}, "healthcheck")

	if code != 1 || stdout != "" || !strings.Contains(stderr, "nerve: not ready: ") {
		t.Errorf("nerve healthcheck = %d, stdout %q, stderr %q; want 1 and not ready", code, stdout, stderr)
	}
}
