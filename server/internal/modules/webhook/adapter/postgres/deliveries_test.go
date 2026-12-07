package postgresadapter_test

import (
	"context"
	"fmt"
	"reflect"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	postgresadapter "github.com/open-nerve/NerveProject/server/internal/modules/webhook/adapter/postgres"
	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/domain"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
)

// statements records each statement a pool's connections send, with its
// arguments: the SQL a store's method runs, as generated.
type statements struct {
	mu   sync.Mutex
	sql  []string
	args [][]any
}

func (s *statements) TraceQueryStart(ctx context.Context, _ *pgx.Conn, d pgx.TraceQueryStartData) context.Context {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.sql, s.args = append(s.sql, d.SQL), append(s.args, d.Args)
	return ctx
}

func (*statements) TraceQueryEnd(context.Context, *pgx.Conn, pgx.TraceQueryEndData) {}

// last is the last statement sent and its arguments.
func (s *statements) last(t *testing.T) (string, []any) {
	t.Helper()
	s.mu.Lock()
	defer s.mu.Unlock()
	if len(s.sql) == 0 {
		t.Fatal("no statement sent")
	}
	return s.sql[len(s.sql)-1], s.args[len(s.args)-1]
}

// newTracedStore is newStore whose pool records its statements.
func newTracedStore(t *testing.T) (*postgresadapter.Store, *pgxpool.Pool, *statements) {
	t.Helper()
	cfg, err := pgxpool.ParseConfig(pgtest.NewDatabase(t))
	if err != nil {
		t.Fatal(err)
	}
	sent := &statements{}
	cfg.ConnConfig.Tracer = sent
	pool, err := pgxpool.NewWithConfig(context.Background(), cfg)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	return postgresadapter.New(pool), pool, sent
}

// row is the webhook id's state that the deliveries write, and what they
// must leave: on, why not, failures, the admin's last write, and the row
// version (xmin), which a statement that writes nothing keeps.
func row(t *testing.T, pool *pgxpool.Pool, id uuid.UUID) string {
	t.Helper()
	var s string
	if err := pool.QueryRow(context.Background(), `SELECT concat_ws(' ', is_active::text, coalesce(disabled_reason, '-'), consecutive_failures,
			to_char(updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD'), updated_by_id, xmin) FROM webhooks WHERE id = $1`, id).Scan(&s); err != nil {
		t.Fatal(err)
	}
	return s
}

// set writes assignments of the webhook id directly, as a fixture.
func set(t *testing.T, pool *pgxpool.Pool, id uuid.UUID, assignments string) {
	t.Helper()
	exec(t, pool, "UPDATE webhooks SET "+assignments+" WHERE id = $1", id)
}

// ActiveHooks reads the workspace's webhooks that are on and undeleted,
// each with its id, its workspace and its five kinds and nothing else, by
// the partial index of the active ones (M8 P2c spec §2.7): EXPLAIN of the
// statement it sends, with sequential scans off, scans that index. A
// webhook that is off, a deleted one and another workspace's are not
// read. Dropping is_active from the statement fails both cells.
func TestActiveHooksReadTheWorkspacesWebhooksThatAreOnByTheirIndex(t *testing.T) {
	s, pool, sent := newTracedStore(t)
	ctx := context.Background()
	w := newWorld(t, pool)
	issues := hook(1, w.workspace, w.owner, now)
	rest := hook(2, w.workspace, w.owner, now)
	rest.Issue, rest.Project, rest.Cycle, rest.Module, rest.IssueComment = false, true, true, true, true
	none := hook(3, w.workspace, w.owner, now)
	none.Issue = false
	off, deleted, other := hook(4, w.workspace, w.owner, now), hook(5, w.workspace, w.owner, now), hook(6, w.other, w.owner, now)
	off.Active = false
	insertHooks(t, s, issues, rest, none, off, deleted, other)
	set(t, pool, deleted.ID, "deleted_at = updated_at")
	// The workspace's history, webhooks off or deleted, which the partial
	// index leaves out.
	exec(t, pool, `INSERT INTO webhooks (id, workspace_id, url, secret_ciphertext, secret_key_id, owner_id, is_active, created_at, updated_at, deleted_at)
		SELECT gen_random_uuid(), $1, 'https://hooks.example/old/' || n, $2, $3, $4, n % 2 = 0, $5, $5, CASE WHEN n % 2 = 0 THEN $5::timestamptz END
		FROM generate_series(1, 800) AS n`, w.workspace, sealed, keyID, w.owner, now)
	exec(t, pool, "ANALYZE webhooks")

	got, err := s.ActiveHooks(ctx, w.workspace)
	if err != nil {
		t.Fatal(err)
	}
	slices.SortFunc(got, func(a, b domain.Webhook) int { return strings.Compare(a.ID.String(), b.ID.String()) })
	var want []domain.Webhook
	for _, h := range []domain.Webhook{issues, rest, none} {
		want = append(want, domain.Webhook{ID: h.ID, WorkspaceID: w.workspace, Project: h.Project, Issue: h.Issue, Cycle: h.Cycle, Module: h.Module,
			IssueComment: h.IssueComment, Active: true})
	}
	if !slices.Equal(got, want) {
		t.Errorf("the active webhooks =\n%+v\nwant\n%+v", got, want)
	}
	sql, args := sent.last(t)
	if empty, err := s.ActiveHooks(ctx, uuid.NewV7()); err != nil || len(empty) != 0 {
		t.Errorf("a workspace with none: %v, %v; want none", empty, err)
	}

	var plan []string
	err = postgres.NewTxManager(pool, time.Second).WithinTx(ctx, func(ctx context.Context) error {
		tx, _ := postgres.Tx(ctx)
		if _, err := tx.Exec(ctx, "SET LOCAL enable_seqscan = off"); err != nil {
			return err
		}
		rows, err := tx.Query(ctx, "EXPLAIN "+sql, args...)
		if err != nil {
			return err
		}
		plan, err = pgx.CollectRows(rows, pgx.RowTo[string])
		return err
	})
	if err != nil {
		t.Fatal(err)
	}
	if text := strings.Join(plan, "\n"); !strings.Contains(text, " on webhooks_workspace_id_active_idx") &&
		!strings.Contains(text, " using webhooks_workspace_id_active_idx") {
		t.Errorf("EXPLAIN %s\n%s\nwant a scan of webhooks_workspace_id_active_idx", sql, text)
	}
	t.Logf("EXPLAIN: %s", strings.Join(plan, " | "))
}

// HookForDelivery reads a webhook as an attempt needs it (M8 P2c spec
// §2.7): every column, its secret sealed, and its deletion, a deleted
// webhook too; a row that is gone, purged, is not found, which ends the
// attempt (re-106 m18 ④).
func TestHookForDeliveryReadsTheWebhookDeletedOrNot(t *testing.T) {
	s, pool := newStore(t)
	ctx := context.Background()
	w := newWorld(t, pool)
	live, gone := hook(1, w.workspace, w.owner, now), hook(2, w.workspace, w.owner, now)
	live.Project, live.DisabledReason, live.Active, live.ConsecutiveFailures = true, domain.DisabledOwnerNotAdmin, false, 4
	insertHooks(t, s, live, gone)
	deletedAt := now.Add(time.Hour)
	set(t, pool, gone.ID, "secret_ciphertext = '\\x0203'::bytea || secret_ciphertext, deleted_at = '"+deletedAt.Format(time.RFC3339Nano)+"'")
	for _, c := range []struct {
		want   domain.Webhook
		sealed []byte
		at     *time.Time
	}{{live, sealed, nil}, {gone, append([]byte{2, 3}, sealed...), &deletedAt}} {
		h, found, err := s.HookForDelivery(ctx, c.want.ID)
		if err != nil || !found {
			t.Fatalf("read webhook %s for a delivery: found %v, %v", c.want.ID, found, err)
		}
		if !reflect.DeepEqual(h.Webhook, c.want) || string(h.Sealed) != string(c.sealed) || !equalTimes(h.DeletedAt, c.at) {
			t.Errorf("webhook %s for a delivery = %+v, sealed %x, deleted %v;\nwant %+v, sealed %x, deleted %v", c.want.ID, h.Webhook, h.Sealed, h.DeletedAt,
				c.want, c.sealed, c.at)
		}
	}
	if h, found, err := s.HookForDelivery(ctx, numberedID(3)); found || err != nil {
		t.Errorf("a purged webhook for a delivery = %+v, %v, %v; want not found", h, found, err)
	}
}

func equalTimes(a, b *time.Time) bool {
	return (a == nil) == (b == nil) && (a == nil || a.Equal(*b))
}

// Disable turns off an undeleted webhook that is on only while the fact
// the attempt judged on stands (M8 P2c spec §2.7, re-106 m5): for
// owner_not_admin the owner it read, for secret_unavailable the key id it
// read. A webhook taken over, given a new secret, turned off already or
// deleted since keeps its row, version and all: the next attempt judges
// again. It never writes the admin's last write (R9); another reason is an
// error.
func TestDisableWritesOnlyWhileTheFactItJudgedStands(t *testing.T) {
	s, pool := newStore(t)
	ctx := context.Background()
	w := newWorld(t, pool)
	var hooks []domain.Webhook
	for n := 1; n <= 7; n++ {
		hooks = append(hooks, hook(n, w.workspace, w.owner, now))
	}
	insertHooks(t, s, hooks...)
	set(t, pool, hooks[4].ID, "is_active = false")
	set(t, pool, hooks[5].ID, "deleted_at = updated_at")
	set(t, pool, hooks[6].ID, "consecutive_failures = 2")
	other := [16]byte{9}
	before := map[uuid.UUID]string{}
	for _, h := range hooks {
		before[h.ID] = row(t, pool, h.ID)
	}
	turnedOff := func(h domain.Webhook, reason string) string {
		return strings.Replace(strings.Fields(before[h.ID])[0], "true", "false", 1) + " " + reason + " " + strings.Join(strings.Fields(before[h.ID])[2:5], " ")
	}
	for _, c := range []struct {
		name   string
		hook   domain.Webhook
		reason domain.DisabledReason
		owner  uuid.UUID
		keyID  [16]byte
		want   string
	}{
		{"its owner not an admin", hooks[0], domain.DisabledOwnerNotAdmin, w.owner, other, turnedOff(hooks[0], "owner_not_admin")},
		{"taken over since", hooks[1], domain.DisabledOwnerNotAdmin, w.deleter, hooks[1].SecretKeyID, ""},
		{"its secret unavailable", hooks[2], domain.DisabledSecretUnavailable, w.deleter, hooks[2].SecretKeyID, turnedOff(hooks[2], "secret_unavailable")},
		{"a new secret since", hooks[3], domain.DisabledSecretUnavailable, w.owner, other, ""},
		{"turned off already", hooks[4], domain.DisabledOwnerNotAdmin, w.owner, hooks[4].SecretKeyID, ""},
		{"deleted", hooks[5], domain.DisabledSecretUnavailable, w.owner, hooks[5].SecretKeyID, ""},
		{"its failures kept", hooks[6], domain.DisabledOwnerNotAdmin, w.owner, hooks[6].SecretKeyID, turnedOff(hooks[6], "owner_not_admin")},
	} {
		t.Run(c.name, func(t *testing.T) {
			if err := s.Disable(ctx, c.hook.ID, c.reason, c.owner, c.keyID); err != nil {
				t.Fatal(err)
			}
			got := row(t, pool, c.hook.ID)
			if c.want == "" {
				if got != before[c.hook.ID] {
					t.Errorf("row = %q; want it unwritten, %q", got, before[c.hook.ID])
				}
				return
			}
			if fields := strings.Fields(got); strings.Join(fields[:5], " ") != c.want || fields[5] == strings.Fields(before[c.hook.ID])[5] {
				t.Errorf("row = %q; want %q, written", got, c.want)
			}
		})
	}
	for _, reason := range []domain.DisabledReason{domain.DisabledFailures, ""} {
		if err := s.Disable(ctx, hooks[1].ID, reason, w.owner, hooks[1].SecretKeyID); err == nil {
			t.Errorf("Disable for %q accepted", reason)
		}
	}
	if got := row(t, pool, hooks[1].ID); got != before[hooks[1].ID] {
		t.Errorf("after the refused reasons, row = %q; want %q", got, before[hooks[1].ID])
	}
}

// RecordFailure counts a failure in one statement (M8 P2c spec §2.5,
// §2.7): one before the limit counts and stays on; the one reaching it
// turns the webhook off for failures; one off already counts and keeps its
// reason, none or another (R9). A deleted webhook is not written, nor is
// the admin's last write. Two failures at once both count, the second
// judging the limit on the first's count: the second waits for the row.
func TestRecordFailureCountsAndTurnsOffAtTheLimit(t *testing.T) {
	s, pool := newStore(t)
	ctx := context.Background()
	w := newWorld(t, pool)
	var hooks []domain.Webhook
	for n := 1; n <= 5; n++ {
		hooks = append(hooks, hook(n, w.workspace, w.owner, now))
	}
	insertHooks(t, s, hooks...)
	set(t, pool, hooks[0].ID, "consecutive_failures = 1")
	set(t, pool, hooks[1].ID, "is_active = false, disabled_reason = 'owner_not_admin', consecutive_failures = 5")
	set(t, pool, hooks[2].ID, "is_active = false, consecutive_failures = 2")
	set(t, pool, hooks[3].ID, "deleted_at = updated_at")
	set(t, pool, hooks[4].ID, "consecutive_failures = 1")
	state := func(id uuid.UUID) string { return strings.Join(strings.Fields(row(t, pool, id))[:5], " ") }
	stamp := "2026-12-06 " + w.owner.String()
	for _, c := range []struct {
		name string
		hook domain.Webhook
		want string
	}{
		{"the one before the limit", hooks[0], "true - 2 " + stamp},
		{"the one at the limit", hooks[0], "false failures 3 " + stamp},
		{"one off for another reason", hooks[1], "false owner_not_admin 6 " + stamp},
		{"one an admin turned off", hooks[2], "false - 3 " + stamp},
	} {
		if err := s.RecordFailure(ctx, c.hook.ID, 3); err != nil {
			t.Fatal(err)
		}
		if got := state(c.hook.ID); got != c.want {
			t.Errorf("%s: %q; want %q", c.name, got, c.want)
		}
	}
	deleted := row(t, pool, hooks[3].ID)
	if err := s.RecordFailure(ctx, hooks[3].ID, 3); err != nil {
		t.Fatal(err)
	}
	if got := row(t, pool, hooks[3].ID); got != deleted {
		t.Errorf("a deleted webhook: %q; want it unwritten, %q", got, deleted)
	}

	tx := postgres.NewTxManager(pool, time.Second)
	held, release, first := make(chan struct{}), make(chan struct{}), make(chan error, 1)
	go func() {
		first <- tx.WithinTx(ctx, func(ctx context.Context) error {
			if err := s.RecordFailure(ctx, hooks[4].ID, 3); err != nil {
				return err
			}
			close(held)
			<-release
			return nil
		})
	}()
	select {
	case <-held:
	case err := <-first:
		t.Fatalf("the first of two failures: %v", err)
	}
	second := make(chan error, 1)
	go func() { second <- s.RecordFailure(ctx, hooks[4].ID, 3) }()
	pgtest.WaitForLockWaitOn(t, pool, "webhooks", 5*time.Second)
	close(release)
	if err := <-first; err != nil {
		t.Fatalf("the first of two failures: %v", err)
	}
	if err := <-second; err != nil {
		t.Fatalf("the second of two failures: %v", err)
	}
	if got := state(hooks[4].ID); got != "false failures 3 "+stamp {
		t.Errorf("two failures at once from 1: %q; want both counted and the second turning it off", got)
	}
}

// ClearFailures zeroes the failures of a webhook after a success and writes
// nothing when there are none (M8 P2c spec §2.7): the row's version stays,
// so a delivery's success costs no write on a healthy webhook. It never
// writes the admin's last write (R9).
func TestClearFailuresWritesOnlyWhenThereAreSome(t *testing.T) {
	s, pool := newStore(t)
	ctx := context.Background()
	w := newWorld(t, pool)
	healthy, failing := hook(1, w.workspace, w.owner, now), hook(2, w.workspace, w.owner, now)
	insertHooks(t, s, healthy, failing)
	set(t, pool, failing.ID, "consecutive_failures = 2")
	before, failed := row(t, pool, healthy.ID), row(t, pool, failing.ID)
	for _, h := range []domain.Webhook{healthy, failing} {
		if err := s.ClearFailures(ctx, h.ID); err != nil {
			t.Fatal(err)
		}
	}
	if got := row(t, pool, healthy.ID); got != before {
		t.Errorf("no failures: %q; want it unwritten, %q", got, before)
	}
	got, was := strings.Fields(row(t, pool, failing.ID)), strings.Fields(failed)
	if fmt.Sprint(got[:2], got[3:5]) != fmt.Sprint(was[:2], was[3:5]) || got[2] != "0" || got[5] == was[5] {
		t.Errorf("two failures: %q; want them cleared, the rest as it was, %q", got, was)
	}
}
