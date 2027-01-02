package bootstrap

import (
	"context"
	"fmt"
	"maps"
	"net/http"
	"reflect"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/open-nerve/NerveProject/server/configs"
	"github.com/open-nerve/NerveProject/server/internal/platform/config"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
	"github.com/open-nerve/NerveProject/server/internal/shared"
	"github.com/open-nerve/NerveProject/server/migrations"
)

// jobPolicy is how the background jobs of a kind are run.
type jobPolicy struct {
	kind  string
	queue string
	// attempts is how often a job that fails is tried before it is given up.
	attempts int
	// timeout is how long one attempt may take.
	timeout time.Duration
	// tx names the kinds of its transactions, as the fields of transactions
	// do; empty for a job each of whose statements stands alone.
	tx string
	// every is, in the configuration, how often a periodic kind runs, the first
	// time as the server starts; nil for a kind that requests enqueue.
	every *time.Duration
}

// jobPolicies is every kind of background job nerve serve runs with c, one
// line each. The tests below hold the wired app to it: a kind that is not
// here fails them, and so does one that runs otherwise.
//
// The transactions are looked for in the fields of what each worker holds
// (txManagersIn), and three ways of holding them escape that: captured by a
// closure, kept in another package's container such as atomic.Value, and
// stored by value when the methods are the pointer's. A kind that has all of
// its transactions so shows none here, against its line; one that has some of
// them so passes, and those go unchecked.
func jobPolicies(c *config.Config) []jobPolicy {
	// A run that stops by itself at its budget has this long after it to give
	// its progress back.
	const rest = 5 * time.Second
	files := c.Files.CleanupBudget + rest
	return []jobPolicy{
		// Periodic, at least hourly: the next interval's run is the retry.
		{"asset.cleanup", "periodic", 1, files, "patient", &c.Files.CleanupInterval},
		{"cleanup.expire_logs", "periodic", 1, c.Cleanup.ExpireLogsBudget + rest, "", &c.Cleanup.ExpireLogsInterval},
		{"mcp.recover_operations", "periodic", 1, 30 * time.Second, "jobs", &c.MCP.RecoveryInterval},
		{"identity.cleanup_expired_sessions", "periodic", 1, time.Minute, "", &c.Auth.SessionCleanupInterval},
		{"planning.freeze_cycles", "periodic", 1, 15*time.Minute + rest, "jobs", &c.Planning.FreezeInterval},
		{"webhook.relink", "periodic", 1, 30 * time.Second, "patient", &c.Webhook.RelinkInterval},
		// Periodic, daily: a run that fails does not wait for the next day's.
		{"cleanup.purge_deleted", "periodic", 5, files, "patient", &c.Cleanup.PurgeInterval},
		{"issue.auto_archive", "periodic", 5, 15*time.Minute + rest, "jobs", &c.Issue.AutoArchiveInterval},
		{"issue.trim_description_versions", "periodic", 5, 15*time.Minute + rest, "jobs", &c.Issue.TrimVersionsInterval},
		// What a request left to delete: given up only after River's 25 attempts,
		// over three weeks.
		{"asset.delete_scope", "default", 25, files, "patient", nil},
		{"issue.delete_rows", "default", 25, c.Cleanup.DeleteBudget + rest, "jobs", nil},
		{"navigation.delete_rows", "default", 25, c.Cleanup.DeleteBudget + rest, "jobs", nil},
		{"notification.delete_rows", "default", 25, c.Cleanup.DeleteBudget + rest, "jobs", nil},
		{"planning.delete_rows", "default", 25, c.Cleanup.DeleteBudget + rest, "jobs", nil},
		// What is stale soon after the request.
		{"issue.crawl_link", "default", 3, 30 * time.Second, "", nil},
		{"notification.fanout", "default", 5, 30 * time.Second, "jobs", nil},
		{"planning.crawl_link", "default", 3, 30 * time.Second, "", nil},
		// A webhook's chain of deliveries. A receiver that refuses one does not
		// fail the job: the chain tries that delivery again by its own schedule.
		{"webhook.drain", "webhook", 25, 30 * time.Second, "patient snapshots", nil},
	}
}

// Each kind's job runs for as long as its line says and in the transactions
// its line says. Both are read off the workers the app has given River, and
// what a transaction is, PostgreSQL says from within it: giving the webhooks'
// deliveries or the files' cleanup transactions with a lock timeout fails
// here. (What each kind of transaction is itself:
// TestTheLockTimeoutOfEachKindOfTransaction.)
func TestEachJobRunsAsItsPolicySays(t *testing.T) {
	t.Parallel()
	cfg := testConfig(t, pgtest.NewEmptyDatabase(t), false)
	// Each its own, so that a job that has another's shows; the modules'
	// deletions share one.
	cfg.Files.CleanupBudget, cfg.Cleanup.ExpireLogsBudget = 11*time.Second, 12*time.Second
	cfg.Cleanup.DeleteBudget = 13 * time.Second
	a := buildApp(t, cfg, migrations.FS())
	got, want := map[string]string{}, map[string]string{}
	for kind, worker := range workersOf(t, a) {
		kinds := map[string]bool{}
		for _, tx := range txManagersIn(worker, map[any]bool{}) {
			kinds[kindOfTransaction(t, a, tx)] = true
		}
		got[kind] = fmt.Sprintf("%s in %q", timeoutOf(worker), strings.Join(slices.Sorted(maps.Keys(kinds)), " "))
	}
	for _, p := range jobPolicies(&cfg) {
		want[p.kind] = fmt.Sprintf("%s in %q", p.timeout, p.tx)
	}
	compareJobs(t, got, want)
}

// Each kind's job is inserted in the queue its line says, with the attempts
// its line says: the periodic ones by their schedules when the server starts,
// the others by the requests here, a work item, a link on it and on a module,
// and the project's deletion, with a webhook told of them.
func TestEachJobIsInsertedAsItsPolicySays(t *testing.T) {
	t.Parallel()
	w := newIssueWorldWith(t, everySchedule)
	waitForStartupRuns(t, w.pool, periodicKinds()...)
	w.turnModulesOn(t, w.web)
	w.newHook(t, "alice", "acme", `{"url":"http://127.0.0.1:9/policies","issue":true}`)
	item, module := w.newWorkItem(t), w.newModule(t, `{"name":"Core"}`)
	for _, links := range []string{linksOf(item), "/api/v0/modules/" + module.String() + "/links"} {
		w.send(t, "bob", http.MethodPost, links, `{"url":"http://169.254.169.254/"}`, http.StatusCreated)
	}
	w.send(t, "alice", http.MethodDelete, "/api/v0/projects/"+w.web.String(), "", http.StatusNoContent)
	rows, err := w.pool.Query(pgtest.Soon(t), "SELECT DISTINCT kind, queue, max_attempts FROM river_job")
	if err != nil {
		t.Fatal(err)
	}
	got, want := map[string]string{}, map[string]string{}
	var p jobPolicy
	if _, err := pgx.ForEachRow(rows, []any{&p.kind, &p.queue, &p.attempts}, func() error {
		if before, twice := got[p.kind]; twice {
			return fmt.Errorf("%s is inserted in two ways, one of them %s", p.kind, before)
		}
		got[p.kind] = fmt.Sprintf("%s, %d attempts", p.queue, p.attempts)
		return nil
	}); err != nil {
		t.Fatal(err)
	}
	for _, p := range jobPolicies(&config.Config{}) {
		want[p.kind] = fmt.Sprintf("%s, %d attempts", p.queue, p.attempts)
	}
	compareJobs(t, got, want)
}

// What a killed process left of a job is taken back after River's rescue time,
// or after what a run of it may take when that is longer (jobs' rescueAfter).
// The configuration refuses each budget from the one on that would make it so.
func TestNoBudgetDelaysTheRescueOfItsJob(t *testing.T) {
	t.Parallel()
	cfg := testConfig(t, pgtest.NewEmptyDatabase(t), false)
	a := buildApp(t, cfg, migrations.FS())
	rescue := time.Duration(fieldOf(t, riverConfig(t, a), "RescueStuckJobsAfter").Int())
	workers := workersOf(t, a)
	for kind, budget := range map[string]struct {
		key string
		is  time.Duration
	}{
		"asset.cleanup":            {"files.cleanup_budget", cfg.Files.CleanupBudget},
		"cleanup.expire_logs":      {"cleanup.expire_logs_budget", cfg.Cleanup.ExpireLogsBudget},
		"issue.delete_rows":        {"cleanup.delete_budget", cfg.Cleanup.DeleteBudget},
		"navigation.delete_rows":   {"cleanup.delete_budget", cfg.Cleanup.DeleteBudget},
		"notification.delete_rows": {"cleanup.delete_budget", cfg.Cleanup.DeleteBudget},
		"planning.delete_rows":     {"cleanup.delete_budget", cfg.Cleanup.DeleteBudget},
	} {
		tooLong := rescue - (timeoutOf(workers[kind]) - budget.is)
		variable := "NERVE_" + strings.ToUpper(strings.ReplaceAll(budget.key, ".", "__"))
		_, err := config.Load(config.Sources{Embedded: configs.FS(), Environ: []string{"NERVE_ENV=test", "NERVE_DATABASE__URL=" + unreachableDB,
			variable + "=" + tooLong.String()}})
		if err == nil || !strings.Contains(err.Error(), budget.key+":") {
			t.Errorf("%s=%s is taken (error %v): a run of %s may then take %s, as long as River waits before it rescues one", budget.key, tooLong, err, kind, rescue)
		}
	}
}

func compareJobs(t *testing.T, got, want map[string]string) {
	t.Helper()
	kinds := maps.Clone(got)
	maps.Copy(kinds, want)
	for _, kind := range slices.Sorted(maps.Keys(kinds)) {
		if got[kind] != want[kind] {
			t.Errorf("%s: %q; its policy says %q", kind, got[kind], want[kind])
		}
	}
}

// workersOf are the workers of the jobs a runs, by kind: those River itself
// holds, from where it keeps them, for neither it nor the runner gives them
// out. Each is a pointer.
func workersOf(t *testing.T, a *app) map[string]reflect.Value {
	t.Helper()
	workers := map[string]reflect.Value{}
	for each := fieldOf(t, fieldOf(t, riverConfig(t, a), "Workers"), "workersMap").MapRange(); each.Next(); {
		worker := fieldOf(t, fieldOf(t, each.Value(), "workUnitFactory"), "worker").Elem()
		workers[each.Key().String()] = reflect.NewAt(worker.Type().Elem(), worker.UnsafePointer())
	}
	return workers
}

// riverConfig is the configuration a gave River.
func riverConfig(t *testing.T, a *app) reflect.Value {
	t.Helper()
	return fieldOf(t, fieldOf(t, reflect.ValueOf(a.jobs), "client"), "config")
}

func fieldOf(t *testing.T, v reflect.Value, name string) reflect.Value {
	t.Helper()
	for v.Kind() == reflect.Interface || v.Kind() == reflect.Pointer {
		v = v.Elem()
	}
	f := v.FieldByName(name)
	if !f.IsValid() {
		t.Fatalf("%s has no field %s: River keeps it elsewhere now", v.Type(), name)
	}
	return f
}

// timeoutOf is what the worker says one attempt may take.
func timeoutOf(worker reflect.Value) time.Duration {
	timeout := worker.MethodByName("Timeout")
	job := reflect.New(timeout.Type().In(0).Elem())
	return time.Duration(timeout.Call([]reflect.Value{job})[0].Int())
}

// txManagersIn are the shared.TxManagers v holds, at any depth of nerve's own
// values, those of unexported fields too; jobPolicies says which it misses.
func txManagersIn(v reflect.Value, seen map[any]bool) []shared.TxManager {
	switch v.Kind() {
	case reflect.Interface, reflect.Pointer:
		if v.IsNil() {
			return nil
		}
	}
	if tx, ok := v.Interface().(shared.TxManager); ok {
		return []shared.TxManager{tx}
	}
	var held []shared.TxManager
	switch v.Kind() {
	case reflect.Interface:
		return txManagersIn(v.Elem(), seen)
	case reflect.Pointer:
		if at := v.Interface(); ofNerve(v.Type().Elem()) && !seen[at] {
			seen[at] = true
			return txManagersIn(v.Elem(), seen)
		}
	case reflect.Slice, reflect.Array:
		for i := range v.Len() {
			held = append(held, txManagersIn(v.Index(i), seen)...)
		}
	case reflect.Map:
		for each := v.MapRange(); each.Next(); {
			held = append(held, txManagersIn(each.Value(), seen)...)
		}
	case reflect.Struct:
		if !ofNerve(v.Type()) {
			return nil
		}
		if !v.CanAddr() { // a value in an interface or a map: its copy can
			copied := reflect.New(v.Type()).Elem()
			copied.Set(v)
			v = copied
		}
		for i := range v.NumField() {
			field := v.Field(i)
			held = append(held, txManagersIn(reflect.NewAt(field.Type(), field.Addr().UnsafePointer()).Elem(), seen)...)
		}
	}
	return held
}

// ofNerve reports whether nerve declares t, whose values may then hold ports.
func ofNerve(t reflect.Type) bool {
	return strings.HasPrefix(t.PkgPath(), "github.com/open-nerve/NerveProject/")
}

// kindOfTransaction is the field of transactions tx is of: a request's by its
// answer to a wait that lasted too long, the others by what PostgreSQL says
// of a transaction begun with it.
func kindOfTransaction(t *testing.T, a *app, tx shared.TxManager) string {
	t.Helper()
	if _, ok := tx.(answeredTx); ok {
		return "requests"
	}
	var lockTimeout, readOnly string
	if err := tx.WithinTx(pgtest.Soon(t), func(ctx context.Context) error {
		return postgres.DB(ctx, a.pool).QueryRow(ctx, "SELECT current_setting('lock_timeout'), current_setting('transaction_read_only')").Scan(&lockTimeout, &readOnly)
	}); err != nil {
		t.Fatal(err)
	}
	switch {
	case readOnly == "on":
		return "snapshots"
	case lockTimeout == "0":
		return "patient"
	default:
		return "jobs"
	}
}
