package app_test

import (
	"testing"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/navigation/domain"
)

// createCalls are a creation's calls of a favorite of target, of kind, in the folder parent, up to the last of its
// locks' path (spec 2.7, 2.8): the workspace's slug and favorite.write's decision on it without a lock; the target read
// without a lock (reads), which names its project and its view; then, in the write's transaction, the workspace's FOR
// SHARE and the decision again, the target's project's and view's (locks), the parent's, her favorite of the target,
// and the target read again under them (again).
func createCalls(kind domain.FavoriteKind, target, parent string, reads, locks, again []string) []string {
	calls := outside(append([]string{"WorkspaceBySlug acme", "Authorize alice favorite.write acme/-"}, reads...)...)
	calls = append(calls, "Begin write", "ShareWorkspaceByID acme", "Authorize alice favorite.write acme/-")
	calls = append(calls, locks...)
	if parent != "" {
		calls = append(calls, "ShareFolder "+parent)
	}
	if target != "" {
		calls = append(calls, "ShareFavoriteOfTarget "+string(kind)+" "+target)
	}
	return append(calls, again...)
}

// A creation of a favorite of each kind, at the top and in a folder, takes its locks in spec 2.8's order: the
// workspace, the target's project, a view, the parent, her favorite of the target. Nothing comes between them.
func TestAFavoritesCreationTakesItsLocksInOrder(t *testing.T) {
	for _, kc := range []struct {
		name, target        string
		kind                domain.FavoriteKind
		id                  uuid.UUID
		reads, locks, again []string
	}{
		{"a project", "web", domain.FavoriteProject, web, []string{"ProjectTargets web"}, targetLocks["proj"], targetReads["proj"]},
		{"a cycle", "sprint", domain.FavoriteCycle, sprint, []string{"Cycles sprint", "ProjectTargets web"}, targetLocks["cyc"], targetReads["cyc"]},
		{"a module", "docs", domain.FavoriteModule, docs, []string{"Modules docs", "ProjectTargets web"}, targetLocks["mod"], targetReads["mod"]},
		{"a project's view", "theirs", domain.FavoriteView, theirs, []string{"ViewTargets theirs", "ProjectTargets web"}, targetLocks["view"], targetReads["view"]},
		{"a workspace's view", "board", domain.FavoriteView, board, []string{"ViewTargets board"}, targetLocks["wsview"], targetReads["wsview"]},
		{"a folder", "", domain.FavoriteFolder, uuid.UUID{}, nil, nil, nil},
	} {
		n := domain.NewFavorite{Kind: kc.kind, Name: ptr("Pinned")}
		if kc.target != "" {
			n = favor(kc.kind, kc.id)
		}
		t.Run(kc.name, func(t *testing.T) {
			s := newShelf()
			_, _, err := s.createFavorite().Execute(as(t), "acme", n)
			wantPath(t, s.world, err, createCalls(kc.kind, kc.target, "", kc.reads, kc.locks, kc.again))
		})
		if kc.target == "" {
			continue // no folder is in a folder
		}
		t.Run(kc.name+" in a folder", func(t *testing.T) {
			s := newShelf()
			folder := favored(uuid.NewV7(), acme, domain.FavoriteFolder, nil, "Work", nil, 1)
			s.stored, s.names[folder.ID] = append(s.stored, folder), "work"
			n.ParentID = &folder.ID
			_, _, err := s.createFavorite().Execute(as(t), "acme", n)
			wantPath(t, s.world, err, createCalls(kc.kind, kc.target, "work", kc.reads, kc.locks, kc.again))
		})
	}
}

// targetReads are the reads of each of alices' targets, before the locks and again under them (Targets.sight): the
// target, its project, and the projects she reads; none of a folder's.
var targetReads = map[string][]string{
	"cyc":    {"Cycles sprint", "ProjectTargets web", "Readable alice acme"},
	"mod":    {"Modules docs", "ProjectTargets web", "Readable alice acme"},
	"proj":   {"ProjectTargets web", "Readable alice acme"},
	"view":   {"ViewTargets theirs", "ProjectTargets web", "Readable alice acme"},
	"wsview": {"ViewTargets board"},
}

// targetLocks are the locks each of alices' targets names (spec 2.8): its project's FOR SHARE, and a view's.
var targetLocks = map[string][]string{
	"cyc": {"Share web"}, "mod": {"Share web"}, "proj": {"Share web"},
	"view": {"Share web", "ShareView theirs"}, "wsview": {"ShareView board"},
}

// rowCalls are the calls of a change or a deletion of alice's favorite name (spec 2.7, 2.8): her favorite read without
// a lock, favorite.write's decision on its workspace and its target's reads; then, in the write's transaction, the
// workspace's FOR SHARE and the decision again, its target's locks, the locks before its own (before: a parent's),
// its own FOR UPDATE, those after it (after: a folder's favorites'), and its target's reads again.
func rowCalls(name string, before, after []string) []string {
	calls := outside(append([]string{"Favorite " + name, "Authorize alice favorite.write acme/-"}, targetReads[name]...)...)
	calls = append(calls, "Begin write", "ShareWorkspaceByID acme", "Authorize alice favorite.write acme/-")
	calls = append(calls, targetLocks[name]...)
	calls = append(calls, before...)
	calls = append(calls, "LockFavorite "+name)
	calls = append(calls, after...)
	return append(calls, targetReads[name]...)
}

// A change and a deletion of a favorite of each target, and of a folder, take their locks in spec 2.8's order: the
// workspace, the target's project, a view, the folder it goes into, its own row, and a deleted folder's favorites.
// Nothing comes between them.
func TestAFavoritesChangeTakesItsLocksInOrder(t *testing.T) {
	for _, row := range []string{"proj", "cyc", "mod", "view", "wsview", "work"} {
		var parent, children []string
		if row == "work" {
			children = []string{"LockFolderChildren work"}
		} else {
			parent = []string{"ShareFolder home"}
		}
		t.Run(row+" changed", func(t *testing.T) {
			s, a := stocked()
			p := domain.FavoritePatch{Sequence: ptr(9.0)}
			if parent != nil {
				p = into(&a.home.ID)
			}
			_, err := s.updateFavorite().Execute(as(t), s.idOf(row), p)
			wantPath(t, s.world, err, rowCalls(row, parent, nil))
		})
		t.Run(row+" deleted", func(t *testing.T) {
			s, _ := stocked()
			wantPath(t, s.world, s.deleteFavorite().Execute(as(t), s.idOf(row)), rowCalls(row, nil, children))
		})
	}
}
