package bootstrap

import (
	"cmp"
	"net/http"
	"slices"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// The interleavings of a work item's writes (M4 design 3.5, 9.3), on
// issueWorld's real database: each write through its module's route, as
// bootstrap wires it. The first write's transaction is held open past its
// writes (heldTx); the second is sent once it is held, and the gate opens
// once the second waits for a row the first holds: a project's, Web's or
// another's, which each of the two takes FOR NO KEY UPDATE (M4 design 3.5,
// M3 design 3.6), or one of a table both write (serializeAt). Every wait
// has a deadline.

// createsIssue is name's creation of a work item in Web with the body body
// gives.
func createsIssue(name string, body func(t *testing.T, w issueWorld) string) racingWrite {
	return func(t *testing.T, w issueWorld, tx shared.TxManager, e *exchange) func() error {
		return w.sending(e, newIssueRoute(t, w.pool, tx), name, http.MethodPost, "/api/v0/projects/"+w.web.String()+"/issues", body(t, w))
	}
}

// named is the body of a work item named name, with no other field.
func named(name string) func(*testing.T, issueWorld) string {
	return func(*testing.T, issueWorld) string { return `{"name":"` + name + `"}` }
}

// itemWrite is a write on Web's work items that an interleaving runs as a
// creation, a change and a deletion alike (M4 design 3.5: P1a's creation
// branch, P1b's change branch, P2's deletion by its creator): prepare
// writes what it needs first, nil for nothing, leaving rows rows on Web's
// work-item side (itemRowCount); write is name's write, with the body body
// gives when it sends one; done is its answer, and gone the code that
// refuses it once its project is gone to its caller.
type itemWrite struct {
	name    string
	prepare func(t *testing.T, w issueWorld)
	rows    int
	write   func(name string, body func(*testing.T, issueWorld) string) racingWrite
	done    int
	gone    string
}

// itemWrites are a creation in Web and a change of its one work item,
// alice's Fix (aWorkItem).
var itemWrites = []itemWrite{
	{"created", nil, 0, createsIssue, http.StatusCreated, "project.not_found"},
	{"changed", aWorkItem, 4, changesIssue, http.StatusOK, "issue.not_found"},
}

// after is prepare, when given, then iw's own preparation.
func (iw itemWrite) after(prepare func(t *testing.T, w issueWorld)) func(t *testing.T, w issueWorld) {
	return func(t *testing.T, w issueWorld) {
		for _, p := range []func(*testing.T, issueWorld){prepare, iw.prepare} {
			if p != nil {
				p(t, w)
			}
		}
	}
}

// webPath is the path of Web, then rest.
func webPath(rest string) func(*testing.T, issueWorld) string {
	return func(_ *testing.T, w issueWorld) string { return "/api/v0/projects/" + w.web.String() + rest }
}

// createdIssue is what the interleavings read of a work item created.
type createdIssue struct {
	SequenceID  int         `json:"sequence_id"`
	SortOrder   float64     `json:"sort_order"`
	AssigneeIDs []uuid.UUID `json:"assignee_ids"`
	CreatedAt   time.Time   `json:"created_at"`
}

// Two creations on Web serialize on its row (M4 design 3.5, 3.7;
// interleaving 1): alice's holds Web FOR NO KEY UPDATE and its rows past
// its writes; bob's, sent then, waits for Web's row, and once hers has
// committed takes the next number, 2, after her 1, and the sort order
// after hers in Backlog, at a moment no earlier than the gate's opening:
// he read the number, the greatest sort order and the clock under the
// lock he took once hers had committed.
func TestTwoCreationsOnAProjectSerialize(t *testing.T) {
	t.Parallel()
	w := newIssueWorld(t)
	var hers, his exchange
	w.serialize(t, createsIssue("alice", named("First")), createsIssue("bob", named("Second")), &hers, &his)
	var first, second createdIssue
	decodeAnswer(t, w.answered(t, hers, http.StatusCreated), &first)
	decodeAnswer(t, w.answered(t, his, http.StatusCreated), &second)
	if first.SequenceID != 1 || second.SequenceID != 2 || second.SortOrder <= first.SortOrder || second.CreatedAt.Before(hers.released) {
		t.Errorf("created %+v, then %+v; want 1, then 2 after it in sort order, made no earlier than %v", first, second, hers.released)
	}
}

// Archiving Web and creating a work item in it serialize on Web's row (M4
// design 3.8; interleaving 8), in both orders: archived first, the
// creation, which passed the precheck, finds Web archived under its lock:
// 409 project.archived, and no work item; created first, the archiving
// waits for it and archives Web with the work item in it.
func TestArchivingAProjectAndCreatingAWorkItemSerialize(t *testing.T) {
	t.Parallel()
	inBothOrders(t, nil, "archived", archivesWeb, "created", createsIssue("bob", named("Fix")), func(t *testing.T, w issueWorld,
		archivedFirst bool, archive, create exchange) {
		w.answered(t, archive, http.StatusOK)
		want := 1
		if archivedFirst {
			w.refused(t, create, http.StatusConflict, "project.archived")
			want = 0
		} else {
			w.answered(t, create, http.StatusCreated)
		}
		if n := w.workItems(t); n != want {
			t.Errorf("Web has %d work items, want %d", n, want)
		}
	})
}

// bobDefaultAssignee makes bob Web's default assignee, through the API.
func bobDefaultAssignee(t *testing.T, w issueWorld) {
	w.send(t, "alice", http.MethodPatch, "/api/v0/projects/"+w.web.String(), `{"default_assignee_id":"`+w.ids["bob"].String()+`"}`,
		http.StatusOK)
}

// Removing Web's default assignee and creating a work item without
// assignees serialize on Web's row (M4 design 3.7; interleaving 22), in
// both orders: bob, the default assignee, removed first, the creation reads
// him no member under its lock and assigns no one; created first, he is
// assigned, and his removal, which waited, leaves that row as it was.
func TestRemovingTheDefaultAssigneeAndCreatingAWorkItemSerialize(t *testing.T) {
	t.Parallel()
	inBothOrders(t, bobDefaultAssignee, "removed", removesBob, "created", createsIssue("alice", named("Fix")), func(t *testing.T,
		w issueWorld, removedFirst bool, removal, create exchange) {
		w.answered(t, removal, http.StatusNoContent)
		var created createdIssue
		decodeAnswer(t, w.answered(t, create, http.StatusCreated), &created)
		want := []uuid.UUID{w.ids["bob"]}
		if removedFirst {
			want = nil
		}
		var kept int
		if err := w.pool.QueryRow(pgtest.Soon(t), "SELECT count(*) FROM issue_assignees WHERE assignee_id = $1 AND deleted_at IS NULL",
			w.ids["bob"]).Scan(&kept); err != nil {
			t.Fatal(err)
		}
		if !slices.Equal(created.AssigneeIDs, want) || kept != len(want) {
			t.Errorf("the work item assigned to %v, %d of bob's rows kept; want %v, each kept", created.AssigneeIDs, kept, want)
		}
	})
}

// The decision under the lock outlives the precheck (M4 design 3.5;
// interleavings 4 and 5, the creation's branch and the change's, and the
// deletion of a work item by its creator, whom AllowCreator lets: 3.4):
// bob, a member of Web, made secret, creates a work item, changes alice's
// Fix, walt's or his own, or deletes his own, while alice's removal of
// him, or her demotion of him to a guest, holds Web past its writes. His
// write passed the precheck, which read him a member, and waits for Web's
// row; once hers commits, the decision under the lock reads him removed,
// who no longer sees Web: 404 project.not_found, or issue.not_found for a
// change or a deletion; or a guest of a project that does not show its
// guests every work item, who finds no work item another created, alice's
// Fix or walt's, their creators' ids before his and after it, as one not
// there: 404 issue.not_found (3.4); and who writes no work item, his own
// or a new one, nor deletes his own: 403 forbidden. His write wrote
// nothing and deleted nothing.
func TestACallerRemovedOrDemotedWhileHisWriteWaitsIsRefused(t *testing.T) {
	t.Parallel()
	// guest is a guest's answer to each write: issue.not_found for alice's
	// Fix and walt's, forbidden for the others.
	guest := map[string]cell{"created": cellForbidden, "changed": cellIssueNotFound, "changed his own": cellForbidden,
		"changed walt's": cellIssueNotFound, "deleted his own": cellForbidden}
	for _, iw := range append(slices.Clone(itemWrites),
		itemWrite{"changed his own", bobsWorkItem, 4, changesIssue, http.StatusOK, "issue.not_found"},
		itemWrite{"changed walt's", waltsWorkItem, 4, changesIssue, http.StatusOK, "issue.not_found"},
		itemWrite{"deleted his own", bobsWorkItem, 4, deletesIssue, http.StatusNoContent, "issue.not_found"}) {
		for _, tt := range []struct {
			name    string
			change  racingWrite
			changed int
			want    cell // a zero status: 404 iw.gone
		}{
			{"removed", removesBob, http.StatusNoContent, cell{}},
			{"made a guest", demotesBob, http.StatusOK, guest[iw.name]},
		} {
			t.Run(iw.name+", "+tt.name, func(t *testing.T) {
				w := newIssueWorld(t)
				w.send(t, "alice", http.MethodPatch, "/api/v0/projects/"+w.web.String(), `{"network":0}`, http.StatusOK)
				iw.after(nil)(t, w)
				var change, written exchange
				w.serialize(t, tt.change, iw.write("bob", named("Mend")), &change, &written)
				w.answered(t, change, tt.changed)
				want := cmp.Or(tt.want, cell{http.StatusNotFound, iw.gone})
				w.refused(t, written, want.status, want.code)
				w.wroteNothing(t, iw)
			})
		}
	}
}
