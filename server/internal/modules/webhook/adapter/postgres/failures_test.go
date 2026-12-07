package postgresadapter_test

import (
	"context"
	"fmt"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5/pgxpool"

	postgresadapter "github.com/open-nerve/NerveProject/server/internal/modules/webhook/adapter/postgres"
	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/domain"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
)

// window is webhook.disable_after in the failures' tests.
const window = time.Hour

// failing is the webhook id's failures as the deliveries write them: on, why not, its failures in a row and the
// moment of the first, as its distance from now, the fixtures' moment, or - for none.
func failing(t *testing.T, pool *pgxpool.Pool, id uuid.UUID) string {
	t.Helper()
	var on bool
	var reason *string
	var failures int
	var since *time.Time
	if err := pool.QueryRow(context.Background(), "SELECT is_active, disabled_reason, consecutive_failures, failing_since FROM webhooks WHERE id = $1",
		id).Scan(&on, &reason, &failures, &since); err != nil {
		t.Fatal(err)
	}
	why, at := "-", "-"
	if reason != nil {
		why = *reason
	}
	if since != nil {
		at = since.Sub(now).String()
	}
	return fmt.Sprintf("%t %s %d %s", on, why, failures, at)
}

// failingHooks are webhooks of w's workspace, stored, one for each of assignments, each seeded with it when it is not
// empty.
func failingHooks(t *testing.T, s *postgresadapter.Store, pool *pgxpool.Pool, w world, assignments ...string) []domain.Webhook {
	t.Helper()
	var hooks []domain.Webhook
	for n, a := range assignments {
		h := hook(n+1, w.workspace, w.owner, now)
		if err := s.InsertWebhook(context.Background(), h, sealed); err != nil {
			t.Fatal(err)
		}
		if a != "" {
			exec(t, pool, "UPDATE webhooks SET "+a+" WHERE id = $1", h.ID)
		}
		hooks = append(hooks, h)
	}
	return hooks
}

// A failed request counts in one statement on the business clock (M8 P2d spec §2.3, R7, re-107 I5): every one adds
// one, and the first keeps its moment, which no later one moves; only the final attempt of a delivery, its last or one
// blocked, judges the window, and turns a webhook on off for failures once its first failure is webhook.disable_after
// ago or more, so that one past the window but not final leaves it on (a sparse webhook's), and the final one within it
// too. One off already keeps its reason, none or another (M8 P2c spec R9); a deleted one is not written; the admin's
// last write never is.
func TestRecordFailureCountsEveryFailureAndJudgesTheWindowOnTheFinalOne(t *testing.T) {
	s, pool := newStore(t)
	ctx := context.Background()
	w := newWorld(t, pool)
	before := "consecutive_failures = 2, failing_since = '" + now.Format(time.RFC3339Nano) + "'"
	cells := []struct {
		name, seed string
		at         time.Duration // after now
		final      bool
		want       string
	}{
		{"the first", "", 0, false, "true - 1 0s"},
		{"the first, final", "", 0, true, "true - 1 0s"},
		{"another within the window", before, 30 * time.Minute, false, "true - 3 0s"},
		{"one past the window, not final", before, 2 * window, false, "true - 3 0s"},
		{"the final one within the window", before, window - time.Microsecond, true, "true - 3 0s"},
		{"the final one as the window ends", before, window, true, "false failures 3 0s"},
		{"the final one, or one blocked, past the window", before, 3 * window, true, "false failures 3 0s"},
		{"one off for another reason", "is_active = false, disabled_reason = 'owner_not_admin', " + before, 3 * window, true,
			"false owner_not_admin 3 0s"},
		{"one an admin turned off", "is_active = false, " + before, 3 * window, true, "false - 3 0s"},
	}
	seeds := []string{}
	for _, c := range cells {
		seeds = append(seeds, c.seed)
	}
	hooks := failingHooks(t, s, pool, w, append(seeds, "deleted_at = updated_at, "+before)...)
	written := rowsOf(t, pool, []string{"is_active", "disabled_reason", "consecutive_failures", "failing_since"}, hookIDs(hooks)...)
	for i, c := range cells {
		if err := s.RecordFailure(ctx, hooks[i].ID, now.Add(c.at), window, c.final); err != nil {
			t.Fatal(err)
		}
		if got := failing(t, pool, hooks[i].ID); got != c.want {
			t.Errorf("%s: %q; want %q", c.name, got, c.want)
		}
	}
	deleted := hooks[len(cells)]
	unwritten := row(t, pool, deleted.ID)
	if err := s.RecordFailure(ctx, deleted.ID, now.Add(3*window), window, true); err != nil {
		t.Fatal(err)
	}
	if got := row(t, pool, deleted.ID); got != unwritten {
		t.Errorf("a deleted webhook: %q; want it unwritten, %q", got, unwritten)
	}
	if got := rowsOf(t, pool, []string{"is_active", "disabled_reason", "consecutive_failures", "failing_since"}, hookIDs(hooks)...); fmt.Sprint(got) !=
		fmt.Sprint(written) {
		t.Errorf("the failures wrote another column\n%q\nwant\n%q", got, written)
	}
}

// Two failures at once both count, and the second judges the window on the first's moment (M8 P2d spec §2.3): it
// waits for the row the first holds and reads its newest version, so the final one an hour after the first turns the
// webhook off.
func TestTwoFailuresAtOnceJudgeOnTheFirstsMoment(t *testing.T) {
	s, pool := newStore(t)
	ctx := context.Background()
	h := failingHooks(t, s, pool, newWorld(t, pool), "")[0]
	held, release, first := make(chan struct{}), make(chan struct{}), make(chan error, 1)
	go func() {
		first <- postgres.NewTxManager(pool, time.Second).WithinTx(ctx, func(ctx context.Context) error {
			if err := s.RecordFailure(ctx, h.ID, now, window, false); err != nil {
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
	go func() { second <- s.RecordFailure(ctx, h.ID, now.Add(window), window, true) }()
	pgtest.WaitForLockWaitOn(t, pool, "webhooks", 5*time.Second)
	close(release)
	if err := <-first; err != nil {
		t.Fatalf("the first of two failures: %v", err)
	}
	if err := <-second; err != nil {
		t.Fatalf("the second of two failures: %v", err)
	}
	if got := failing(t, pool, h.ID); got != "false failures 2 0s" {
		t.Errorf("two failures at once: %q; want both counted and the second, final, turning it off on the first's moment", got)
	}
}

// A success clears the failures in a row and their moment, and writes nothing when there are none (M8 P2d spec
// §2.3): the row's version stays, so a healthy webhook's deliveries cost no write; a deleted one is not written; the
// admin's last write never is.
func TestClearFailuresClearsBothAndWritesOnlyWhenThereAreSome(t *testing.T) {
	s, pool := newStore(t)
	ctx := context.Background()
	since := "consecutive_failures = 2, failing_since = '" + now.Format(time.RFC3339Nano) + "'"
	hooks := failingHooks(t, s, pool, newWorld(t, pool), "", since, "deleted_at = updated_at, "+since)
	healthy, deleted := row(t, pool, hooks[0].ID), row(t, pool, hooks[2].ID)
	written := rowsOf(t, pool, []string{"consecutive_failures", "failing_since"}, hooks[1].ID)
	for _, h := range hooks {
		if err := s.ClearFailures(ctx, h.ID); err != nil {
			t.Fatal(err)
		}
	}
	if got := row(t, pool, hooks[0].ID); got != healthy {
		t.Errorf("no failures: %q; want it unwritten, its version kept, %q", got, healthy)
	}
	if got := failing(t, pool, hooks[1].ID); got != "true - 0 -" {
		t.Errorf("two failures: %q; want both columns cleared", got)
	}
	if got := rowsOf(t, pool, []string{"consecutive_failures", "failing_since"}, hooks[1].ID); fmt.Sprint(got) != fmt.Sprint(written) {
		t.Errorf("clearing wrote another column\n%q\nwant\n%q", got, written)
	}
	if got := row(t, pool, hooks[2].ID); got != deleted {
		t.Errorf("a deleted webhook: %q; want it unwritten, %q", got, deleted)
	}
}

// Turning a failing webhook on again (Apply) and giving one off for its secret a new one (Regenerated) clear its
// failures and their moment together, which the store writes within webhooks_failing_since_check (M8 P2d spec §2.3,
// re-107 m7 ①).
func TestTurningOnAndANewSecretClearTheMomentWithTheFailures(t *testing.T) {
	s, pool := newStore(t)
	ctx := context.Background()
	w := newWorld(t, pool)
	since := ", consecutive_failures = 3, failing_since = '" + now.Format(time.RFC3339Nano) + "'"
	hooks := failingHooks(t, s, pool, w, "is_active = false, disabled_reason = 'failures'"+since,
		"is_active = false, disabled_reason = 'secret_unavailable'"+since)
	off, unopened := found(t, s, hooks[0].ID), found(t, s, hooks[1].ID)
	on, _ := off.Apply(domain.Patch{Active: new(true)}, w.deleter, now.Add(window))
	if err := s.UpdateWebhook(ctx, app.Change{ID: on.ID, URL: on.URL, Project: on.Project, Issue: on.Issue, Cycle: on.Cycle, Module: on.Module,
		IssueComment: on.IssueComment, Active: on.Active, DisabledReason: on.DisabledReason, ConsecutiveFailures: on.ConsecutiveFailures,
		FailingSince: on.FailingSince, OwnerID: on.OwnerID, UpdatedAt: on.UpdatedAt, UpdatedByID: on.UpdatedByID}); err != nil {
		t.Fatalf("turning it on: %v", err)
	}
	renewed := unopened.Regenerated([16]byte{0xcd}, w.deleter, now.Add(window))
	if err := s.RegenerateSecret(ctx, app.NewSecret{ID: renewed.ID, Sealed: sealed, KeyID: renewed.SecretKeyID, OwnerID: renewed.OwnerID,
		Active: renewed.Active, DisabledReason: renewed.DisabledReason, ConsecutiveFailures: renewed.ConsecutiveFailures,
		FailingSince: renewed.FailingSince, UpdatedAt: renewed.UpdatedAt, UpdatedByID: renewed.UpdatedByID}); err != nil {
		t.Fatalf("a new secret: %v", err)
	}
	for _, h := range hooks {
		if got := failing(t, pool, h.ID); got != "true - 0 -" {
			t.Errorf("webhook %s: %q; want on, its failures and their moment cleared", h.ID, got)
		}
	}
}
