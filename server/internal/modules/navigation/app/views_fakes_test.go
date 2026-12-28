package app_test

import (
	"context"
	"errors"
	"slices"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/navigation/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/navigation/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
	"github.com/open-nerve/NerveProject/server/internal/shared/sharedtest"
)

// The accounts, the workspace, the project and the moment of the views' tests: alice calls, bob owns the views of
// others. Their names are how the calls are logged.
var (
	alice, bob = uuid.NewV7(), uuid.NewV7()
	acme, web  = uuid.NewV7(), uuid.NewV7()
	moment     = time.Date(2026, 11, 20, 9, 30, 0, 123456000, time.UTC)
)

// world is the fakes of the ports of a call on the views, one value for all of them but the transactions and the
// words: Workspaces, Projects, ViewReader, ViewLocker, ViewWriter, FavoriteCascades and the Authorizer. calls logs each
// call, in order, as sharedtest.Note does, between its transaction's beginning and end.
type world struct {
	calls []string
	names map[uuid.UUID]string
	// slugs are the undeleted workspaces by slug as read without a lock; slugsLocked, when not nil, as read under the
	// lock; workspaceGone, the workspaces deleted while the lock waited.
	slugs, slugsLocked map[string]uuid.UUID
	workspaceGone      map[uuid.UUID]bool
	// projects are the undeleted projects' facts as read without a lock; underLock, those that differ under the
	// lock, nil for one deleted while it waited.
	projects  map[uuid.UUID]app.ProjectFacts
	underLock map[uuid.UUID]*app.ProjectFacts
	// views are the undeleted views as read without a lock; viewsLocked, those that differ as LockView reads them,
	// nil for one deleted while it waited; listed, what a list answers.
	views       map[uuid.UUID]domain.View
	viewsLocked map[uuid.UUID]*domain.View
	listed      []domain.View
	// decide answers Authorize, told whether the call is in a transaction (under the locks, for a write).
	decide func(action shared.Action, t shared.Target, inTx bool) (shared.Grant, error)
	// inserted and updated are the views InsertView and UpdateView stored, deleted the views DeleteView deleted;
	// cascaded, the favorites FavoriteCascades deleted.
	inserted, updated []insertion
	deleted           []deletion
	cascaded          []cascadeCall
}

// insertion is a view InsertView or UpdateView stored and its writer.
type insertion struct {
	view domain.View
	by   uuid.UUID
}

// deletion is a view DeleteView deleted, when and by whom.
type deletion struct {
	id, by uuid.UUID
	at     time.Time
}

// member is a project member's grant, which every rule of the views allows.
var member = shared.Grant{WorkspaceRole: shared.RoleMember, ProjectRole: shared.RoleMember}

// newWorld is acme, slug "acme", and its project web, whose views are turned on; alice is allowed every action as a
// member.
func newWorld() *world {
	return &world{
		names:    map[uuid.UUID]string{alice: "alice", bob: "bob", acme: "acme", web: "web"},
		slugs:    map[string]uuid.UUID{"acme": acme},
		projects: map[uuid.UUID]app.ProjectFacts{web: {WorkspaceID: acme, IssueViewsView: true}},
		views:    map[uuid.UUID]domain.View{},
		decide: func(shared.Action, shared.Target, bool) (shared.Grant, error) {
			return member, nil
		},
	}
}

func (w *world) name(id uuid.UUID) string {
	if id == (uuid.UUID{}) {
		return "-"
	}
	if n, ok := w.names[id]; ok {
		return n
	}
	return id.String()
}

func (w *world) note(ctx context.Context, format string, args ...any) {
	sharedtest.Note(ctx, &w.calls, format, args...)
}

// tx is a transaction manager of the world, "read" or "write"; clock, its clock.
func (w *world) tx(name string) *sharedtest.Tx { return &sharedtest.Tx{Log: &w.calls, Name: name} }
func (w *world) clock() sharedtest.Clock       { return sharedtest.Clock{At: moment, Log: &w.calls} }

func (w *world) WorkspaceBySlug(ctx context.Context, slug string) (uuid.UUID, bool, error) {
	w.note(ctx, "WorkspaceBySlug %s", slug)
	id, found := w.slugs[slug]
	return id, found, nil
}

func (w *world) ShareWorkspaceBySlug(ctx context.Context, slug string) (uuid.UUID, bool, error) {
	w.note(ctx, "ShareWorkspaceBySlug %s", slug)
	slugs := w.slugs
	if w.slugsLocked != nil {
		slugs = w.slugsLocked
	}
	id, found := slugs[slug]
	return id, found, nil
}

func (w *world) ShareWorkspaceByID(ctx context.Context, id uuid.UUID) (bool, error) {
	w.note(ctx, "ShareWorkspaceByID %s", w.name(id))
	return !w.workspaceGone[id], nil
}

func (w *world) Facts(ctx context.Context, id uuid.UUID) (app.ProjectFacts, bool, error) {
	w.note(ctx, "Facts %s", w.name(id))
	f, found := w.projects[id]
	return f, found, nil
}

func (w *world) Share(ctx context.Context, id uuid.UUID) (app.ProjectFacts, bool, error) {
	w.note(ctx, "Share %s", w.name(id))
	if f, differs := w.underLock[id]; differs {
		if f == nil {
			return app.ProjectFacts{}, false, nil
		}
		return *f, true, nil
	}
	f, found := w.projects[id]
	return f, found, nil
}

func (w *world) Authorize(ctx context.Context, actor shared.Actor, action shared.Action, t shared.Target) (shared.Grant, error) {
	w.note(ctx, "Authorize %s %s %s/%s", w.name(actor.UserID), action, w.name(t.WorkspaceID), w.name(t.ProjectID))
	return w.decide(action, t, sharedtest.InTx(ctx))
}

func (w *world) ProjectViews(ctx context.Context, project uuid.UUID, ownedBy *uuid.UUID) ([]domain.View, error) {
	w.note(ctx, "ProjectViews %s owned %s", w.name(project), w.owner(ownedBy))
	return w.listed, nil
}

func (w *world) WorkspaceViews(ctx context.Context, workspace uuid.UUID, ownedBy *uuid.UUID) ([]domain.View, error) {
	w.note(ctx, "WorkspaceViews %s owned %s", w.name(workspace), w.owner(ownedBy))
	return w.listed, nil
}

func (w *world) owner(ownedBy *uuid.UUID) string {
	if ownedBy == nil {
		return "any"
	}
	return w.name(*ownedBy)
}

func (w *world) View(ctx context.Context, id uuid.UUID) (domain.View, bool, error) {
	w.note(ctx, "View %s", w.name(id))
	v, found := w.views[id]
	return v, found, nil
}

func (w *world) LockView(ctx context.Context, id uuid.UUID) (domain.View, bool, error) {
	w.note(ctx, "LockView %s", w.name(id))
	if v, differs := w.viewsLocked[id]; differs {
		if v == nil {
			return domain.View{}, false, nil
		}
		return *v, true, nil
	}
	v, found := w.views[id]
	return v, found, nil
}

func (w *world) InsertView(ctx context.Context, v domain.View, by uuid.UUID) error {
	w.note(ctx, "InsertView")
	w.inserted = append(w.inserted, insertion{v, by})
	return nil
}

func (w *world) UpdateView(ctx context.Context, v domain.View, by uuid.UUID) error {
	w.note(ctx, "UpdateView %s by %s", w.name(v.ID), w.name(by))
	w.updated = append(w.updated, insertion{v, by})
	return nil
}

func (w *world) DeleteView(ctx context.Context, id uuid.UUID, at time.Time, by uuid.UUID) error {
	w.note(ctx, "DeleteView %s by %s", w.name(id), w.name(by))
	w.deleted = append(w.deleted, deletion{id: id, by: by, at: at})
	return nil
}

func (w *world) DeleteFavoritesOfTarget(ctx context.Context, kind domain.FavoriteKind, id uuid.UUID, at time.Time, by uuid.UUID) error {
	w.note(ctx, "DeleteFavoritesOfTarget %s %s by %s", kind, w.name(id), w.name(by))
	w.cascaded = append(w.cascaded, cascadeCall{kind, id, at, by})
	return nil
}

func (w *world) DeleteFavoritesOfProject(ctx context.Context, project uuid.UUID, at time.Time, by uuid.UUID) error {
	w.note(ctx, "DeleteFavoritesOfProject %s by %s", w.name(project), w.name(by))
	w.cascaded = append(w.cascaded, cascadeCall{"", project, at, by})
	return nil
}

// words are a kind's fake words: they log that they were asked, keep what they were given and refuse with problems.
type words struct {
	w        *world
	kind     string
	problems []shared.FieldError
	filters  map[string][]string
	display  *shared.ListDisplayFilters
}

func (s *words) Validate(filters map[string][]string, display *shared.ListDisplayFilters) []shared.FieldError {
	s.w.calls = append(s.w.calls, "Validate "+s.kind)
	s.filters, s.display = filters, display
	return s.problems
}

// as is ctx with alice, the caller.
func as(t *testing.T) context.Context {
	return shared.WithActor(t.Context(), shared.Actor{UserID: alice})
}

// reads are the world's reads, in its "read" transactions.
func (w *world) reads() app.ViewReads { return app.NewViewReads(w, w, w, w, w.tx("read")) }

// writes are the world's writes of a view, in its "write" transactions, with the kinds' words.
func (w *world) writes(project, workspace *words) app.ViewWriteDeps {
	return app.ViewWriteDeps{Locks: app.NewViewLocks(w, w, w, w, w, w.tx("write")), Words: app.ViewWords{Project: project, Workspace: workspace}, Views: w,
		Favorites: w, Clock: w.clock()}
}

// wroteNothing fails t unless the world stored, changed and deleted no view and read no clock.
func wroteNothing(t *testing.T, w *world) {
	t.Helper()
	if len(w.inserted)+len(w.updated)+len(w.deleted) != 0 {
		t.Errorf("wrote: inserted %+v, updated %+v, deleted %+v; want nothing", w.inserted, w.updated, w.deleted)
	}
	sharedtest.WantNone(t, w.calls, "Now")
}

// decided are alice's decision on action and target before her write's transaction, and in it again: the steps of the
// lock paths a test of a write names, whatever is read and locked around them, which locks_test.go and
// favorite_locks_test.go pin.
func decided(action, target string) []string {
	decision := "Authorize alice " + action + " " + target
	return []string{decision + sharedtest.OutsideTx, "Begin write", decision}
}

// outside are steps made outside the transaction.
func outside(steps ...string) []string {
	out := make([]string, len(steps))
	for i, step := range steps {
		out[i] = step + sharedtest.OutsideTx
	}
	return out
}

// wantRead fails t unless alice's read was one transaction, in which action was decided on target and, after it, own
// was read, call for call: each read once, whatever the rows.
func wantRead(t *testing.T, w *world, action, target string, own ...string) {
	t.Helper()
	outOfIt := func(call string) bool { return strings.HasSuffix(call, sharedtest.OutsideTx) }
	if slices.Index(w.calls, "Begin read") != 0 || slices.ContainsFunc(w.calls, outOfIt) {
		t.Errorf("calls %q; want them all in the read's transaction", w.calls)
	}
	if got, want := sharedtest.After(t, w.calls, "Authorize alice "+action+" "+target), append(own, "Commit read"); !slices.Equal(got, want) {
		t.Errorf("after its decision, calls\n%q\nwant\n%q", got, want)
	}
}

// wantStoppedAt fails t unless w's calls have steps in order and the last of them is the last call of all, its
// transaction's rollback apart, with no write and no reading of the clock but those among them.
func wantStoppedAt(t *testing.T, w *world, steps ...string) {
	t.Helper()
	calls := w.calls
	if n := len(calls); n > 0 && strings.HasPrefix(calls[n-1], "Rollback ") {
		calls = calls[:n-1]
	}
	sharedtest.WantWrites(t, calls, steps...)
	sharedtest.WantStoppedAt(t, calls, steps...)
}

// calledNothing fails t unless w called no port.
func calledNothing(t *testing.T, w *world) {
	t.Helper()
	if len(w.calls) != 0 {
		t.Errorf("calls %q; want none", w.calls)
	}
}

// wantSame fails t unless err is want itself, the one value its code answers with.
func wantSame(t *testing.T, err, want error) {
	t.Helper()
	if err != want {
		t.Errorf("err = %v (%T); want %v itself", err, err, want)
	}
}

// wantForbidden fails t unless err is the Authorizer's 403.
func wantForbidden(t *testing.T, err error) {
	t.Helper()
	if !errors.Is(err, shared.Forbidden()) {
		t.Errorf("err = %v; want forbidden", err)
	}
}

// fieldsOf is the fields of the 422 err, failing t when it is not one.
func fieldsOf(t *testing.T, err error) []shared.FieldError {
	t.Helper()
	var e *shared.Error
	if !errors.As(err, &e) || e.Code != shared.CodeValidationFailed {
		t.Fatalf("err = %v; want validation_failed", err)
	}
	return e.Fields
}
