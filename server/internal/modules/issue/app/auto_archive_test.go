package app_test

import (
	"context"
	"errors"
	"reflect"
	"slices"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/issue/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
	"github.com/open-nerve/NerveProject/server/internal/shared/sharedtest"
)

// This fixture models transaction commit/rollback, so swallowed errors or a
// single transaction across projects change the observable committed result.
type archiveWorld struct {
	*fakeProject
	candidates     []uuid.UUID
	lockedProjects map[uuid.UUID]app.LockedProject
	results        map[uuid.UUID][]uuid.UUID
	rows           []app.AutoArchiveRows
	activities     []app.ActivityRow
	events         []shared.Event
	committed      []uuid.UUID
	failProject    uuid.UUID
	cancel         context.CancelFunc
	// openCycles and openModules are each project's cycles and modules
	// that keep its work items (OpenPlanning), on any day asked about.
	openCycles, openModules map[uuid.UUID][]uuid.UUID
	// publications are the work items of each PublishAll, in their order.
	publications [][]uuid.UUID
}

func archiveSetup() (*archiveWorld, app.AutoArchiveDeps) {
	l := &callLog{}
	f := &archiveWorld{fakeProject: &fakeProject{log: l, states: []app.StateRef{{ID: bob, Group: domain.GroupCompleted}, {ID: alice, Group: domain.GroupCancelled}, {ID: dave, Group: "started"}}}, candidates: []uuid.UUID{web, acme}, lockedProjects: map[uuid.UUID]app.LockedProject{web: {WorkspaceID: acme, ArchiveIn: 2}, acme: {WorkspaceID: acme, ArchiveIn: 1}}, results: map[uuid.UUID][]uuid.UUID{web: {dave, bob}, acme: {alice}},
		openCycles: map[uuid.UUID][]uuid.UUID{web: {cycleNow.ID, cycleNext.ID}}, openModules: map[uuid.UUID][]uuid.UUID{web: {moduleAuth.ID}, acme: {moduleBilling.ID}}}
	return f, app.AutoArchiveDeps{Policies: f, Projects: f, States: f, Planning: f, Issues: f, Tx: f, Clock: sharedtest.Clock{At: time.Date(2026, 3, 31, 10, 0, 0, 123456000, time.UTC), Log: &l.calls}, Events: f}
}

// archiveNow is the instant archiveSetup's clock stands at, as the calls
// log it.
const archiveNow = "2026-03-31T10:00:00.123456Z"

// OpenTargets answers the project's open cycles and modules, logging the
// day's instant it is asked on.
func (f *archiveWorld) OpenTargets(ctx context.Context, id uuid.UUID, now time.Time) ([]uuid.UUID, []uuid.UUID, error) {
	if err := f.log.add(ctx, "OpenTargets", id, now.Format(time.RFC3339Nano)); err != nil {
		return nil, nil, err
	}
	return f.openCycles[id], f.openModules[id], nil
}
func (f *archiveWorld) ArchiveProjects(ctx context.Context) ([]uuid.UUID, error) {
	return f.candidates, f.log.add(ctx, "Scan")
}
func (f *archiveWorld) Lock(ctx context.Context, id uuid.UUID) (app.LockedProject, bool, error) {
	if f.waited != nil {
		f.waited()
	}
	p, ok := f.lockedProjects[id]
	return p, ok, f.log.add(ctx, "Lock", id)
}
func (f *archiveWorld) AutoArchive(ctx context.Context, r app.AutoArchiveRows) ([]uuid.UUID, error) {
	f.rows = append(f.rows, r)
	if err := f.log.add(ctx, "Update", r.ProjectID); err != nil {
		return nil, err
	}
	if r.ProjectID == f.failProject {
		return nil, errDisk
	}
	ids := f.results[r.ProjectID]
	f.committed = append(f.committed, ids...)
	delete(f.results, r.ProjectID)
	return ids, nil
}
func (f *archiveWorld) InsertActivities(ctx context.Context, rows []app.ActivityRow) error {
	f.activities = append(f.activities, rows...)
	return f.log.add(ctx, "Activities")
}
func (f *archiveWorld) PublishAll(ctx context.Context, events []shared.Event) error {
	var items []uuid.UUID
	for _, e := range events {
		items = append(items, e.Entity.ID)
	}
	f.publications = append(f.publications, items)
	for _, e := range events {
		f.events = append(f.events, e)
		if err := f.log.add(ctx, "Event", e.Entity.ID); err != nil {
			return err
		}
	}
	return nil
}
func (f *archiveWorld) WithinTx(ctx context.Context, fn func(context.Context) error) error {
	oldA, oldE, oldC := len(f.activities), len(f.events), len(f.committed)
	oldR := map[uuid.UUID][]uuid.UUID{}
	for k, v := range f.results {
		oldR[k] = slices.Clone(v)
	}
	err := fakeTx{f.log}.WithinTx(ctx, func(ctx context.Context) error {
		if err := f.log.add(ctx, "Tx"); err != nil {
			return err
		}
		return fn(ctx)
	})
	if err != nil {
		f.activities = f.activities[:oldA]
		f.events = f.events[:oldE]
		f.committed = f.committed[:oldC]
		f.results = oldR
		f.log.calls = append(f.log.calls, "Rollback")
	} else {
		f.log.calls = append(f.log.calls, "Commit")
	}
	if f.cancel != nil {
		f.cancel()
	}
	return err
}

func TestAutoArchiveProjectTransactionsAndSystemIdentity(t *testing.T) {
	f, d := archiveSetup()
	n, err := app.NewAutoArchive(d).Execute(context.Background())
	if n != 3 || err != nil {
		t.Fatalf("Execute = %d,%v", n, err)
	}
	want := []string{"Scan outside tx", "Begin", "Tx", line("Lock", web), line("States", web), "Now", line("OpenTargets", web, archiveNow), line("Update", web), "Activities", line("Event", bob), line("Event", dave), "Commit", "Begin", "Tx", line("Lock", acme), line("States", acme), "Now", line("OpenTargets", acme, archiveNow), line("Update", acme), "Activities", line("Event", alice), "Commit"}
	if !slices.Equal(f.log.calls, want) {
		t.Fatalf("calls = %v; want %v", f.log.calls, want)
	}
	// A project's round is one publication of its events (M7 P1b spec R12).
	if !reflect.DeepEqual(f.publications, [][]uuid.UUID{{bob, dave}, {alice}}) {
		t.Fatalf("publications = %v; want one a project", f.publications)
	}
	cutoffs := []time.Time{time.Date(2026, 1, 30, 10, 0, 0, 123456000, time.UTC), time.Date(2026, 3, 1, 10, 0, 0, 123456000, time.UTC)}
	if len(f.rows) != len(cutoffs) {
		t.Fatalf("rows=%d want=%d", len(f.rows), len(cutoffs))
	}
	for i, r := range f.rows {
		if !r.Cutoff.Equal(cutoffs[i]) || !r.At.Equal(d.Clock.(sharedtest.Clock).At) || !slices.Equal(r.StateIDs, []uuid.UUID{bob, alice}) {
			t.Errorf("row %d = %+v", i, r)
		}
		// Each project's own open cycles and modules, as OpenTargets answered them (M6 P3a spec R9).
		if !slices.Equal(r.OpenCycles, f.openCycles[r.ProjectID]) || !slices.Equal(r.OpenModules, f.openModules[r.ProjectID]) {
			t.Errorf("row %d keeps cycles %v and modules %v; want %v and %v", i, r.OpenCycles, r.OpenModules, f.openCycles[r.ProjectID], f.openModules[r.ProjectID])
		}
	}
	if len(f.activities) != 3 || len(f.events) != 3 {
		t.Fatalf("activities/events=%d/%d want=3/3", len(f.activities), len(f.events))
	}
	seen := map[uuid.UUID]bool{}
	for i, a := range f.activities {
		e := f.events[i]
		if a.ActorID != nil || a.Activity.Field == nil || *a.Activity.Field != "archived_at" || a.Activity.NewValue == nil || *a.Activity.NewValue != "archive" || a.Activity.OldValue != nil || !a.At.Equal(d.Clock.(sharedtest.Clock).At) {
			t.Errorf("system activity = %+v", a)
		}
		if e.ActorID != nil || e.Type != domain.EventIssueArchived || e.Entity != (shared.EntityRef{Kind: "issue", ID: a.IssueID}) || !e.OccurredAt.Equal(a.At) || e.ID == (uuid.UUID{}) || e.ID == a.IssueID || seen[e.ID] || !reflect.DeepEqual(e.Changes, []shared.Change{{Field: "archived_at", New: eventString("archive")}}) {
			t.Errorf("event = %+v", e)
		}
		seen[e.ID] = true
	}
	n, err = app.NewAutoArchive(d).Execute(context.Background())
	if n != 0 || err != nil || len(f.activities) != 3 || len(f.events) != 3 {
		t.Fatalf("retry = %d,%v; activities/events=%d/%d", n, err, len(f.activities), len(f.events))
	}
}
func eventString(s string) *string { return &s }

func TestAutoArchiveRechecksPolicyUnderLock(t *testing.T) {
	for _, mode := range []string{"deleted", "archived", "disabled", "changed", "no terminal states", "no projects"} {
		t.Run(mode, func(t *testing.T) {
			f, d := archiveSetup()
			f.candidates = []uuid.UUID{web}
			f.waited = func() {
				p := f.lockedProjects[web]
				switch mode {
				case "deleted":
					delete(f.lockedProjects, web)
					return
				case "archived":
					p.Archived = true
				case "disabled":
					p.ArchiveIn = 0
				case "changed":
					p.ArchiveIn = 1
				case "no terminal states":
					f.states = []app.StateRef{{ID: dave, Group: "started"}}
				}
				f.lockedProjects[web] = p
			}
			if mode == "no projects" {
				f.candidates = nil
			}
			n, err := app.NewAutoArchive(d).Execute(context.Background())
			if err != nil {
				t.Fatal(err)
			}
			if mode == "changed" {
				if n != 2 || len(f.rows) != 1 || !f.rows[0].Cutoff.Equal(time.Date(2026, 3, 1, 10, 0, 0, 123456000, time.UTC)) {
					t.Fatalf("policy not read under lock: %d %+v", n, f.rows)
				}
			} else if n != 0 || len(f.rows) != 0 || slices.Contains(f.log.calls, "Now") {
				t.Fatalf("skip = %d, rows %v, calls %v", n, f.rows, f.log.calls)
			}
		})
	}
}
func TestAutoArchivePropagatesEveryPortFailure(t *testing.T) {
	ports := map[string]string{"the first event": line("Event", bob), "the last event": line("Event", dave)}
	for _, port := range []string{"Scan", "Tx", "Lock", "States", "OpenTargets", "Update", "Activities"} {
		ports[port] = port
	}
	for name, port := range ports {
		t.Run(name, func(t *testing.T) {
			f, d := archiveSetup()
			f.log.fail = port
			n, err := app.NewAutoArchive(d).Execute(context.Background())
			// An event of web's fails web's round alone: acme's commits (M8 P5 spec §2.5).
			var want []uuid.UUID
			if strings.HasPrefix(port, "Event") {
				want = []uuid.UUID{alice}
			}
			if n != len(want) || !errors.Is(err, errDisk) || !slices.Equal(f.committed, want) || len(f.activities) != len(want) || len(f.events) != len(want) {
				t.Fatalf("failure = %d,%v, committed=%v activities=%v events=%v", n, err, f.committed, f.activities, f.events)
			}
		})
	}
}
func TestAutoArchivePreservesCommittedProjectsOnFailureAndRetry(t *testing.T) {
	f, d := archiveSetup()
	f.failProject = acme
	n, err := app.NewAutoArchive(d).Execute(context.Background())
	if n != 2 || !errors.Is(err, errDisk) || len(f.activities) != 2 || len(f.events) != 2 {
		t.Fatalf("partial = %d,%v, activities/events=%d/%d", n, err, len(f.activities), len(f.events))
	}
	f.failProject = uuid.UUID{}
	n, err = app.NewAutoArchive(d).Execute(context.Background())
	if n != 1 || err != nil || len(f.activities) != 3 || len(f.events) != 3 {
		t.Fatalf("retry = %d,%v activities/events=%d/%d", n, err, len(f.activities), len(f.events))
	}
}
func TestAutoArchiveCancellation(t *testing.T) {
	for _, before := range []bool{true, false} {
		t.Run(map[bool]string{true: "before scan", false: "between projects"}[before], func(t *testing.T) {
			f, d := archiveSetup()
			ctx, cancel := context.WithCancel(context.Background())
			defer cancel()
			if before {
				cancel()
			} else {
				f.cancel = cancel
			}
			n, err := app.NewAutoArchive(d).Execute(ctx)
			want := 2
			if before {
				want = 0
			}
			if n != want || !errors.Is(err, context.Canceled) {
				t.Fatalf("cancel = %d,%v; want %d,Canceled", n, err, want)
			}
			if !before && len(f.rows) != 1 {
				t.Fatalf("cancelled next project still updated: len(f.rows) = %d, want 1", len(f.rows))
			}
		})
	}
}

// mobile is a third candidate project, whose round archives its one work item, mobileItem.
var mobile, mobileItem = uuid.NewV7(), uuid.NewV7()

// withMobile adds mobile to f's candidates, after web and acme.
func withMobile(f *archiveWorld) {
	f.candidates = append(f.candidates, mobile)
	f.lockedProjects[mobile] = app.LockedProject{WorkspaceID: acme, ArchiveIn: 1}
	f.results[mobile] = []uuid.UUID{mobileItem}
}

// cancelAfter is tx, ending the run's context once the left-th of its transactions has ended.
type cancelAfter struct {
	tx     shared.TxManager
	left   int
	cancel context.CancelFunc
}

func (c *cancelAfter) WithinTx(ctx context.Context, fn func(context.Context) error) error {
	err := c.tx.WithinTx(ctx, fn)
	if c.left--; c.left == 0 {
		c.cancel()
	}
	return err
}

// A project's failure does not stop the run (M8 P5 spec §2.5, M6-18): web, acme, whose update fails, and mobile, each
// in a transaction of its own; acme's is rolled back, web's and mobile's are committed and counted, and the run
// answers acme's error whole, with acme's id.
func TestAutoArchiveGoesOnPastAFailedProject(t *testing.T) {
	f, d := archiveSetup()
	withMobile(f)
	f.failProject = acme
	n, err := app.NewAutoArchive(d).Execute(context.Background())
	if n != 3 || !errors.Is(err, errDisk) || !strings.Contains(err.Error(), acme.String()) {
		t.Fatalf("Execute = %d, %v; want web's 2 and mobile's 1, and acme's failure with its id %s", n, err, acme)
	}
	round := func(id uuid.UUID, rest ...string) []string {
		return append([]string{"Begin", "Tx", line("Lock", id), line("States", id), "Now", line("OpenTargets", id, archiveNow), line("Update", id)}, rest...)
	}
	want := slices.Concat([]string{"Scan outside tx"}, round(web, "Activities", line("Event", bob), line("Event", dave), "Commit"),
		round(acme, "Rollback"), round(mobile, "Activities", line("Event", mobileItem), "Commit"))
	if !slices.Equal(f.log.calls, want) {
		t.Errorf("calls\n%q\nwant\n%q", f.log.calls, want)
	}
	if !slices.Equal(f.committed, []uuid.UUID{dave, bob, mobileItem}) || len(f.activities) != 3 || len(f.events) != 3 {
		t.Errorf("committed %v, activities/events %d/%d; want web's and mobile's, 3/3", f.committed, len(f.activities), len(f.events))
	}
}

// The run stops as its context ends, before the next project, and answers the failures before it with the context's
// error (M8 P5 spec §2.5, M6-18): web fails, acme commits, the context ends, and mobile is not locked.
func TestAutoArchiveStopsAtItsContextsEndWithTheFailuresBefore(t *testing.T) {
	f, d := archiveSetup()
	withMobile(f)
	f.failProject = web
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	d.Tx = &cancelAfter{tx: f, left: 2, cancel: cancel}
	n, err := app.NewAutoArchive(d).Execute(ctx)
	if n != 1 || !errors.Is(err, errDisk) || !strings.Contains(err.Error(), web.String()) || !errors.Is(err, context.Canceled) {
		t.Fatalf("Execute = %d, %v; want acme's 1, web's failure with its id %s and the context's end", n, err, web)
	}
	if slices.Contains(f.log.calls, line("Lock", mobile)) || !slices.Equal(f.committed, []uuid.UUID{alice}) {
		t.Errorf("committed %v, calls %q; want acme's alice committed and mobile not locked", f.committed, f.log.calls)
	}
}
