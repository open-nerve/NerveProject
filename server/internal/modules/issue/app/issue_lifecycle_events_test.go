package app_test

import (
	"errors"
	"slices"
	"testing"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue/app"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

func TestIssueDeletionEvents(t *testing.T) {
	for _, fail := range []bool{false, true} {
		t.Run(line("publisher fails", fail), func(t *testing.T) {
			_, w, id := newDelete()
			w.issues.subtree = []uuid.UUID{uuid.NewV7(), id, uuid.NewV7()}
			p := &recordedEvents{t: t, before: func(shared.Event) {
				if len(w.issues.deletions) != 14 || w.issues.relationWrites != 1 {
					t.Fatal("event preceded complete subtree batch writes")
				}
			}}
			if fail {
				p.fail = errDisk
			}
			uc := app.NewDeleteIssue(app.DeleteIssueDeps{Locks: w.locks, Clock: clockAt{at: clockNow, log: w.log}, Delete: app.NewIssueRemoval(app.IssueRemovalDeps{Events: p, Rows: w.issues, Relations: app.NewRelationDeletions(w.issues, w.project)})})
			err := uc.Execute(as(alice), id)
			if fail {
				if !errors.Is(err, errDisk) || len(p.rows) != 1 {
					t.Fatalf("failure=%v events=%d", err, len(p.rows))
				}
				return
			}
			if err != nil {
				t.Fatal(err)
			}
			if len(p.rows) != len(w.issues.subtree) {
				t.Fatalf("deleted events=%d want %d", len(p.rows), len(w.issues.subtree))
			}
			seen := map[uuid.UUID]bool{}
			for n, e := range p.rows {
				wantIssueEvent(t, &recordedEvents{rows: []shared.Event{e}}, "issue.deleted", w.issues.subtree[n], nil)
				if seen[e.ID] {
					t.Fatal("subtree events reused identity")
				}
				seen[e.ID] = true
			}
			if eventClockReads(w) != 1 {
				t.Fatal("deletion must share one business clock reading")
			}
		})
	}
}

// A deletion publishes its subtree's issue.deleted at once, in the subtree's order (M8 P2d spec R17): one PublishAll,
// so that the webhooks' subscriber starts their chains once in the transaction.
func TestADeletionPublishesItsSubtreesEventsAtOnce(t *testing.T) {
	_, w, id := newDelete()
	w.issues.subtree = []uuid.UUID{uuid.NewV7(), id, uuid.NewV7()}
	p := &recordedEvents{t: t}
	uc := app.NewDeleteIssue(app.DeleteIssueDeps{Locks: w.locks, Clock: clockAt{at: clockNow, log: w.log}, Delete: app.NewIssueRemoval(app.IssueRemovalDeps{Events: p, Rows: w.issues, Relations: app.NewRelationDeletions(w.issues, w.project)})})
	if err := uc.Execute(as(alice), id); err != nil {
		t.Fatal(err)
	}
	got := make([]uuid.UUID, len(p.rows))
	for i, e := range p.rows {
		got[i] = e.Entity.ID
	}
	if p.batches != 1 || !slices.Equal(got, w.issues.subtree) {
		t.Errorf("%d publications of %v; want one of the subtree's %v, in its order", p.batches, got, w.issues.subtree)
	}
}

func TestIssueArchivalEvents(t *testing.T) {
	for _, on := range []bool{true, false} {
		for _, noop := range []bool{false, true} {
			for _, fail := range []bool{false, true} {
				t.Run(line("archive noop fail", []bool{on, noop, fail}), func(t *testing.T) {
					_, _, w, id := newArchive()
					if on == noop {
						w.issues.archivedAt = &earlier
					}
					p := &recordedEvents{t: t, before: func(shared.Event) {
						if w.issues.archival == nil || len(w.issues.activities) != 1 {
							t.Fatal("event preceded archival and activity writes")
						}
					}}
					if fail {
						p.fail = errDisk
					}
					d := app.ArchiveIssueDeps{Events: p, Locks: w.locks, Issues: w.issues, States: w.project, Clock: clockAt{at: clockNow, log: w.log}}
					execute := app.NewUnarchiveIssue(d).Execute
					kind := "issue.unarchived"
					changes := []shared.Change{{Field: "archived_at", Old: evptr("archive"), New: evptr("restore")}}
					if on {
						execute = app.NewArchiveIssue(d).Execute
						kind = "issue.archived"
						changes = []shared.Change{{Field: "archived_at", New: evptr("manual_archive")}}
					}
					_, err := execute(as(alice), id)
					if noop {
						if err != nil || len(p.rows) != 0 || eventClockReads(w) != 0 {
							t.Fatalf("noop err=%v events=%d clock=%d", err, len(p.rows), eventClockReads(w))
						}
						return
					}
					if fail {
						if !errors.Is(err, errDisk) {
							t.Fatalf("publisher error=%v", err)
						}
					} else if err != nil {
						t.Fatal(err)
					}
					wantIssueEvent(t, p, kind, id, changes)
					if eventClockReads(w) != 1 {
						t.Fatal("archival must share one business clock reading")
					}
				})
			}
		}
	}
}
