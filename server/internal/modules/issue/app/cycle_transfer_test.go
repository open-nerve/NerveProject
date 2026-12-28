package app

import (
	"context"
	"errors"
	"fmt"
	"reflect"
	"slices"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
	"github.com/open-nerve/NerveProject/server/internal/shared/sharedtest"
)

// cycleTransferRows are the transfer's store as fakes: each call in order, as "name count-or-ids at by"; what each
// write was given; the work items the removal answers; and the failure of a call by its name.
type cycleTransferRows struct {
	ctx        context.Context
	calls      []string
	removed    []CycleTransfer
	joins      []CycleJoins
	activities []ActivityRow
	changed    []ChangedRows
	issues     []uuid.UUID
	fail       map[string]error
}

func (r *cycleTransferRows) call(ctx context.Context, name string, args ...any) error {
	if ctx != r.ctx {
		return errors.New(name + " lost the transfer's transaction's context")
	}
	r.calls = append(r.calls, fmt.Sprint(append([]any{name}, args...)...))
	return r.fail[name]
}

func (r *cycleTransferRows) RemoveTransferredCycleIssues(ctx context.Context, t CycleTransfer) ([]uuid.UUID, error) {
	r.removed = append(r.removed, t)
	return slices.Clone(r.issues), r.call(ctx, "RemoveTransferredCycleIssues", " ", t.From.ID, " ", t.At.Format(time.RFC3339Nano), " ", t.By)
}

func (r *cycleTransferRows) InsertTransferredCycleIssues(ctx context.Context, j CycleJoins) error {
	r.joins = append(r.joins, j)
	return r.call(ctx, "InsertTransferredCycleIssues", " ", j.CycleID, " ", j.At.Format(time.RFC3339Nano), " ", j.By)
}

func (r *cycleTransferRows) InsertActivities(ctx context.Context, rows []ActivityRow) error {
	r.activities = append(r.activities, rows...)
	return r.call(ctx, "InsertActivities", " ", len(rows))
}

func (r *cycleTransferRows) MarkChanged(ctx context.Context, c ChangedRows) error {
	r.changed = append(r.changed, c)
	return r.call(ctx, "MarkChanged", " ", c.IDs, " ", c.At.Format(time.RFC3339Nano), " ", c.By)
}

// transferEvents is the transfer's batch publisher as a fake: each publication's events, with the calls the store had
// been asked when it came; and the failure it answers.
type transferEvents struct {
	rows    *cycleTransferRows
	batches [][]shared.Event
	after   [][]string
	fail    error
}

func (e *transferEvents) PublishAll(ctx context.Context, events []shared.Event) error {
	if ctx != e.rows.ctx {
		return errors.New("PublishAll lost the transfer's transaction's context")
	}
	e.batches, e.after = append(e.batches, slices.Clone(events)), append(e.after, slices.Clone(e.rows.calls))
	return e.fail
}

// transferOf is a transfer of the work items in two states from Sprint 1 to Sprint 2, by an account at a moment of
// microseconds, as planning asks for it (M6 P4 spec 2.6).
func transferOf() CycleTransfer {
	return CycleTransfer{ProjectID: uuid.NewV7(), WorkspaceID: uuid.NewV7(), From: domain.Named{ID: uuid.NewV7(), Name: "Sprint 1"},
		To: domain.Named{ID: uuid.NewV7(), Name: "Sprint 2"}, StateIDs: []uuid.UUID{uuid.NewV7(), uuid.NewV7()}, By: uuid.NewV7(),
		At: time.Date(2026, 11, 10, 9, 30, 0, 123456000, time.UTC)}
}

// A transfer moves the work items of the cycle it leaves into the one it joins, in its transaction (M6 P4 spec 2.6,
// R8): the removal asked of the transfer as planning gave it; then one new row of the joined cycle for each work item
// the removal answers, in its order, each with a fresh id, in the transfer's workspace and project, by its account at
// its moment; then one row of activity for each, in that order, updated, field cycles, from the left cycle's name to
// the joined one's, their ids the old and the new identifier, by the account at the moment; then exactly those work
// items last changed by the transfer. It answers how many moved. Nothing else is written: no other table (its one
// publication: TestATransferPublishesEachMovedWorkItemsUpdate).
func TestTransferringACyclesWorkItems(t *testing.T) {
	tr := transferOf()
	a, b := uuid.NewV7(), uuid.NewV7()
	rows := &cycleTransferRows{ctx: t.Context(), issues: []uuid.UUID{a, b}}
	n, err := NewCycleTransfers(rows, &transferEvents{rows: rows}).TransferCycleIssues(rows.ctx, tr)
	if err != nil || n != 2 {
		t.Fatalf("TransferCycleIssues() = %d, %v; want 2", n, err)
	}
	at, by := tr.At.Format(time.RFC3339Nano), tr.By
	want := []string{fmt.Sprint("RemoveTransferredCycleIssues ", tr.From.ID, " ", at, " ", by),
		fmt.Sprint("InsertTransferredCycleIssues ", tr.To.ID, " ", at, " ", by), "InsertActivities 2", fmt.Sprint("MarkChanged ", []uuid.UUID{a, b}, " ", at, " ", by)}
	sharedtest.WantWrites(t, rows.calls, want...)
	if !reflect.DeepEqual(rows.removed, []CycleTransfer{tr}) {
		t.Errorf("removal asked of %+v, want the transfer %+v", rows.removed, tr)
	}
	j := rows.joins[0]
	if wantJoins := (CycleJoins{IDs: j.IDs, IssueIDs: []uuid.UUID{a, b}, CycleID: tr.To.ID, WorkspaceID: tr.WorkspaceID, ProjectID: tr.ProjectID,
		By: by, At: tr.At}); !reflect.DeepEqual(j, wantJoins) || len(j.IDs) != 2 || slices.Contains(j.IDs, uuid.Nil()) || j.IDs[0] == j.IDs[1] {
		t.Errorf("joins %+v; want %+v, two fresh ids", j, wantJoins)
	}
	field, from, to := "cycles", "Sprint 1", "Sprint 2"
	moved := domain.Activity{Field: &field, Verb: domain.VerbUpdated, OldValue: &from, NewValue: &to, OldIdentifier: &tr.From.ID,
		NewIdentifier: &tr.To.ID, Comment: "updated cycle from "}
	if !reflect.DeepEqual(moved, domain.CycleMoved(tr.From, tr.To)) {
		t.Fatalf("domain.CycleMoved() = %+v, want %+v", domain.CycleMoved(tr.From, tr.To), moved)
	}
	for i, item := range []uuid.UUID{a, b} {
		got := rows.activities[i]
		want := ActivityRow{ID: got.ID, WorkspaceID: tr.WorkspaceID, ProjectID: tr.ProjectID, IssueID: item, Activity: moved, ActorID: &by, At: tr.At}
		if got.ID == uuid.Nil() || slices.Contains(j.IDs, got.ID) || !reflect.DeepEqual(got, want) {
			t.Errorf("activity %d: %+v\nwant %+v", i, got, want)
		}
	}
	if rows.activities[0].ID == rows.activities[1].ID {
		t.Errorf("two rows of activity share an id: rows.activities = %+v", rows.activities)
	}
	if !reflect.DeepEqual(rows.changed, []ChangedRows{{IDs: []uuid.UUID{a, b}, By: by, At: tr.At}}) {
		t.Errorf("changed %+v, want both work items by the transferring account at the transfer", rows.changed)
	}
}

// A transfer that finds no work item to move writes nothing past the removal: no membership, no activity, no work
// item changed. It answers 0, which is no refusal (M6 P4 spec 2.6: 200 with 0).
func TestTransferringNoWorkItem(t *testing.T) {
	rows := &cycleTransferRows{ctx: t.Context()}
	n, err := NewCycleTransfers(rows, &transferEvents{rows: rows}).TransferCycleIssues(rows.ctx, transferOf())
	if err != nil || n != 0 {
		t.Fatalf("TransferCycleIssues() = %d, %v; want 0", n, err)
	}
	if len(rows.calls) != 1 || rows.joins != nil || rows.activities != nil || rows.changed != nil {
		t.Errorf("calls %q, joins %+v, activity %+v, changed %+v; want the removal alone", rows.calls, rows.joins, rows.activities, rows.changed)
	}
}

// A write that fails stops the transfer with its error, which fails planning's transaction: nothing after it is
// written, and no count is answered.
func TestTransferStopsAtAFailure(t *testing.T) {
	for _, step := range []string{"RemoveTransferredCycleIssues", "InsertTransferredCycleIssues", "InsertActivities", "MarkChanged"} {
		t.Run(step, func(t *testing.T) {
			failure := errors.New(step + " failed")
			rows := &cycleTransferRows{ctx: t.Context(), issues: []uuid.UUID{uuid.NewV7()}, fail: map[string]error{step: failure}}
			if n, err := NewCycleTransfers(rows, &transferEvents{rows: rows}).TransferCycleIssues(rows.ctx, transferOf()); !errors.Is(err, failure) || n != 0 {
				t.Fatalf("TransferCycleIssues() = %d, %v; want 0 and its failure", n, err)
			}
			if last := rows.calls[len(rows.calls)-1]; !strings.HasPrefix(last, step) {
				t.Errorf("calls %q, want them to end at it", rows.calls)
			}
		})
	}
}

// A transfer that moves work items publishes, after all its writes, in its transaction, once (M8 P2a spec 2.2, 2.7):
// one issue.updated for each work item it moved, in the order the removal answers them, each of the work item, in the
// transfer's workspace and project, by its account at its moment, a fresh id each, its one change its activity's row,
// cycles from the left cycle's name and id to the joined one's. None to move publishes nothing. Its publication's
// failure is the transfer's, which answers no count; a write's failure publishes nothing.
func TestATransferPublishesEachMovedWorkItemsUpdate(t *testing.T) {
	tr := transferOf()
	a, b, c := uuid.NewV7(), uuid.NewV7(), uuid.NewV7()
	rows := &cycleTransferRows{ctx: t.Context(), issues: []uuid.UUID{c, a, b}}
	events := &transferEvents{rows: rows}
	if n, err := NewCycleTransfers(rows, events).TransferCycleIssues(rows.ctx, tr); err != nil || n != 3 {
		t.Fatalf("TransferCycleIssues() = %d, %v; want 3", n, err)
	}
	if len(events.batches) != 1 {
		t.Fatalf("published %d times, want once: %+v", len(events.batches), events.batches)
	}
	if !slices.Equal(events.after[0], rows.calls) || len(rows.calls) != 4 {
		t.Errorf("published after %q, want after every write, %q", events.after[0], rows.calls)
	}
	from, to := "Sprint 1", "Sprint 2"
	seen := map[uuid.UUID]bool{}
	for i, issue := range []uuid.UUID{c, a, b} {
		if i >= len(events.batches[0]) {
			t.Fatalf("events %+v; want one for each of the three moved", events.batches[0])
		}
		got := events.batches[0][i]
		want := shared.Event{ID: got.ID, Type: domain.EventIssueUpdated, OccurredAt: tr.At, WorkspaceID: tr.WorkspaceID, ProjectID: tr.ProjectID,
			ActorID: &tr.By, Entity: shared.EntityRef{Kind: "issue", ID: issue},
			Changes: []shared.Change{{Field: "cycles", Old: &from, New: &to, OldID: &tr.From.ID, NewID: &tr.To.ID}}}
		if got.ID == uuid.Nil() || seen[got.ID] || !reflect.DeepEqual(got, want) {
			t.Errorf("event %d: %+v\nwant %+v", i, got, want)
		}
		seen[got.ID] = true
	}
	if len(events.batches[0]) != 3 {
		t.Errorf("published %d events, want one for each of the three moved", len(events.batches[0]))
	}

	none := &cycleTransferRows{ctx: t.Context()}
	quiet := &transferEvents{rows: none}
	if n, err := NewCycleTransfers(none, quiet).TransferCycleIssues(none.ctx, tr); err != nil || n != 0 || quiet.batches != nil {
		t.Errorf("none to move: TransferCycleIssues() = %d, %v, published %+v; want 0 and nothing", n, err, quiet.batches)
	}

	failure := errors.New("a subscriber failed")
	failing := &cycleTransferRows{ctx: t.Context(), issues: []uuid.UUID{a}}
	refused := &transferEvents{rows: failing, fail: failure}
	if n, err := NewCycleTransfers(failing, refused).TransferCycleIssues(failing.ctx, tr); !errors.Is(err, failure) || n != 0 || len(refused.batches) != 1 {
		t.Errorf("a refused publication: TransferCycleIssues() = %d, %v after %d publications; want 0 and its failure", n, err, len(refused.batches))
	}

	for _, step := range []string{"RemoveTransferredCycleIssues", "InsertTransferredCycleIssues", "InsertActivities", "MarkChanged"} {
		stopped := &cycleTransferRows{ctx: t.Context(), issues: []uuid.UUID{a}, fail: map[string]error{step: errors.New(step + " failed")}}
		silent := &transferEvents{rows: stopped}
		if _, err := NewCycleTransfers(stopped, silent).TransferCycleIssues(stopped.ctx, tr); err == nil || silent.batches != nil {
			t.Errorf("%s failed: %v, published %+v; want its failure and nothing published", step, err, silent.batches)
		}
	}
}
