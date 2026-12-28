package app_test

import (
	"slices"
	"strings"
	"testing"

	"github.com/open-nerve/NerveProject/server/internal/modules/navigation/domain"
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
		if port, _, _ := strings.Cut(call, " "); slices.Contains([]string{"share", "lock", "authorize", "begin"}, port) {
			t.Errorf("%q after the last lock and decision, the calls were\n%q", call, w.calls)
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
		return "authorize alice view." + verb + " acme/web", "authorize alice workspace_view." + verb + " acme/-"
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
		{"a project's view created", create(onWeb), []string{"words project", "facts web", created,
			"begin write", "share workspace acme", "share project web", created}},
		{"a workspace's view created", create(onAcme), []string{"words workspace", "slug acme", createdInAcme,
			"begin write", "share slug acme", createdInAcme}},
		{"a project's view changed", changing(update, webView), []string{"view webView", updated, "words project",
			"begin write", "share workspace acme", "share project web", "lock view webView", updated}},
		{"a workspace's view changed", changing(update, acmeView), []string{"view acmeView", updatedInAcme, "words workspace",
			"begin write", "share workspace acme", "lock view acmeView", updatedInAcme}},
		{"a project's view deleted", changing(remove, webView), []string{"view webView", deleted,
			"begin write", "share workspace acme", "share project web", "lock view webView", deleted}},
		{"a workspace's view deleted", changing(remove, acmeView), []string{"view acmeView", deletedInAcme,
			"begin write", "share workspace acme", "lock view acmeView", deletedInAcme}},
	} {
		t.Run(tt.name, func(t *testing.T) {
			w := newWorld()
			wantPath(t, w, tt.write(t, w), tt.path)
		})
	}
}
