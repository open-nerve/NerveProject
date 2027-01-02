package postgresadapter_test

import (
	"errors"
	"testing"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue/app"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// Any missing node must reject the entire preview. Silently shrinking it
// would authorize a different operation than the original deletion command.
func TestNativeTreeRefusesPartialVisibility(t *testing.T) {
	s, pool := newStore(t)
	me := newAccount(t, pool, "delegate@corp.com")
	author := newAccount(t, pool, "other@corp.com")
	acme := newWorkspace(t, pool, "tree")
	web, ops := newProject(t, pool, acme, "WEB"), newProject(t, pool, acme, "OPS")
	mine, theirs, other := uuid.NewV7(), uuid.NewV7(), uuid.NewV7()
	newIssue(t, pool, web, mine, 1, me)
	newIssue(t, pool, web, theirs, 2, author)
	newIssue(t, pool, ops, other, 1, me)
	exec(t, pool, "UPDATE issues SET archived_at = now() WHERE id = $1", theirs)
	q := app.NativeTreeQuery{Actor: me, Project: web.id, OwnOnly: true, Issues: []uuid.UUID{mine}}
	if rows, err := s.NativeTree(t.Context(), q); err != nil || len(rows) != 1 || rows[0].ID != mine {
		t.Fatal("own", err)
	}
	q.Issues = []uuid.UUID{mine, theirs}
	if rows, err := s.NativeTree(t.Context(), q); !errors.Is(err, shared.ErrNotVisible) || len(rows) != 0 {
		t.Fatal("partial tree exposed", err)
	}
	q.OwnOnly = false
	if rows, err := s.NativeTree(t.Context(), q); err != nil || len(rows) != 2 || rows[1].ArchivedAt == nil {
		t.Fatal("full coverage", err)
	}
	q.Issues = []uuid.UUID{mine, other}
	if rows, err := s.NativeTree(t.Context(), q); !errors.Is(err, shared.ErrNotVisible) || len(rows) != 0 {
		t.Fatal("cross-project tree exposed", err)
	}
}
