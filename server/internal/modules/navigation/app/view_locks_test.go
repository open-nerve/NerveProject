package app_test

import (
	"slices"
	"strings"
	"testing"

	"github.com/open-nerve/NerveProject/server/internal/modules/navigation/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared/sharedtest"
)

// The locks the module's writes take (P3b spec 2.6, P3c spec 2.8) are pinned here and in the _locks_test.go files, call
// for call, and only here: a view's (ViewLocks), a favorite's (FavoriteLocks) and a recording's (RecentLocks). The writes'
// own tests name the steps they are about.

// wantPath fails t unless a write went through, its calls beginning with path, and locked and decided nothing after it.
func wantPath(t *testing.T, w *world, err error, path []string) {
	t.Helper()
	if err != nil || len(w.calls) < len(path) || !slices.Equal(w.calls[:len(path)], path) {
		t.Fatalf("the write = %v, calls\n%q\nwant them to begin\n%q", err, w.calls, path)
	}
	for _, call := range w.calls[len(path):] {
		for _, holds := range []string{"Share", "Lock", "Authorize", "Begin"} {
			if strings.HasPrefix(call, holds) {
				t.Errorf("%q after the last lock and decision, the calls were\n%q", call, w.calls)
			}
		}
	}
}

// A write of a view reads what it names and decides on it outside its transaction, takes its locks in one order (the
// workspace's row, for a project's view the project's, and for a change or a deletion the view's, last), and decides
// again on what they hold. Nothing comes between them.
func TestAViewsWriteTakesItsLocksInOrder(t *testing.T) {
	create := func(c creating) func(*testing.T, *world) error {
		return func(t *testing.T, w *world) error {
			project, workspace := noWords(w)
			_, err := c.create(t, w, project, workspace, domain.NewView{Name: "v"})
			return err
		}
	}
	changing := func(c change, view func(*world) domain.View) func(*testing.T, *world) error {
		return func(t *testing.T, w *world) error { return c.run(t, w, own(w, view(w)).ID) }
	}
	on := func(verb string) (project, workspace string) {
		return "Authorize alice view." + verb + " acme/web", "Authorize alice workspace_view." + verb + " acme/-"
	}
	created, createdInAcme := on("create")
	updated, updatedInAcme := on("update")
	deleted, deletedInAcme := on("delete")
	update, remove := changes[0], changes[1]
	for _, tt := range []struct {
		name  string
		write func(*testing.T, *world) error
		path  []string
	}{
		{"a project's view created", create(onWeb), []string{"Validate project", "Facts web outside tx", created + sharedtest.OutsideTx,
			"Begin write", "ShareWorkspaceByID acme", "Share web", created}},
		{"a workspace's view created", create(onAcme), []string{"Validate workspace", "WorkspaceBySlug acme outside tx", createdInAcme + sharedtest.OutsideTx,
			"Begin write", "ShareWorkspaceBySlug acme", createdInAcme}},
		{"a project's view changed", changing(update, webView), []string{"View webView outside tx", updated + sharedtest.OutsideTx, "Validate project",
			"Begin write", "ShareWorkspaceByID acme", "Share web", "LockView webView", updated}},
		{"a workspace's view changed", changing(update, acmeView), []string{"View acmeView outside tx", updatedInAcme + sharedtest.OutsideTx, "Validate workspace",
			"Begin write", "ShareWorkspaceByID acme", "LockView acmeView", updatedInAcme}},
		{"a project's view deleted", changing(remove, webView), []string{"View webView outside tx", deleted + sharedtest.OutsideTx,
			"Begin write", "ShareWorkspaceByID acme", "Share web", "LockView webView", deleted}},
		{"a workspace's view deleted", changing(remove, acmeView), []string{"View acmeView outside tx", deletedInAcme + sharedtest.OutsideTx,
			"Begin write", "ShareWorkspaceByID acme", "LockView acmeView", deletedInAcme}},
	} {
		t.Run(tt.name, func(t *testing.T) {
			w := newWorld()
			wantPath(t, w, tt.write(t, w), tt.path)
		})
	}
}
