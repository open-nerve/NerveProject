package app_test

import (
	"context"
	"reflect"
	"slices"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/issue/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// listing is newRelate's world with more work items: shelved, bob's,
// archived, of web; mine, alice's, of ops; hidden, carol's, and unseen,
// bob's, of lab, a project alice does not see; boxed, alice's, of attic,
// an archived project. web, the work item's own project, is archived too.
// ops shows alice, its guest, only her own work items (Grant.OwnOnly):
// mine, not carol's far. relations are the work item's relations as the
// store answers them, in the order they were made, which is not the
// others' id order: far's duplicate of it; its blocked_by mine; its
// relates_to shelved; near's blocked_by it; hidden's relates_to it;
// boxed's duplicate of it; its duplicate of unseen.
type listing struct {
	relating
	shelved, mine, hidden, boxed, unseen domain.Issue
	lab, attic                           uuid.UUID
	relations                            []domain.Relation
	projects                             *relationProjects
}

// newListing is listIssueRelations over listing's world, web's work item
// 7, carol's, its work item.
func newListing() (*app.ListIssueRelations, *world, *fakeRelations, uuid.UUID, listing) {
	_, w, rel, id, r := newRelate()
	l := listing{relating: r, lab: uuid.NewV7(), attic: uuid.NewV7()}
	l.shelved = domain.Issue{IssueSummary: domain.IssueSummary{ID: uuid.NewV7(), WorkspaceID: acme, ProjectID: web, SequenceID: 9, Name: "Shelved", CreatedByID: &bob,
		ArchivedAt: &earlier}}
	l.mine = domain.Issue{IssueSummary: domain.IssueSummary{ID: uuid.NewV7(), WorkspaceID: acme, ProjectID: ops, SequenceID: 4, Name: "Mine", CreatedByID: &alice}}
	l.hidden = domain.Issue{IssueSummary: domain.IssueSummary{ID: uuid.NewV7(), WorkspaceID: acme, ProjectID: l.lab, SequenceID: 1, Name: "Hidden", CreatedByID: &carol}}
	l.boxed = domain.Issue{IssueSummary: domain.IssueSummary{ID: uuid.NewV7(), WorkspaceID: acme, ProjectID: l.attic, SequenceID: 2, Name: "Boxed", CreatedByID: &alice}}
	l.unseen = domain.Issue{IssueSummary: domain.IssueSummary{ID: uuid.NewV7(), WorkspaceID: acme, ProjectID: l.lab, SequenceID: 2, Name: "Unseen", CreatedByID: &bob}}
	for _, o := range []domain.Issue{l.shelved, l.mine, l.hidden, l.boxed, l.unseen} {
		w.issues.others[o.ID] = o
	}
	made := func(n int, p, from, to uuid.UUID, t domain.RelationType) domain.Relation {
		return domain.Relation{ID: uuid.NewV7(), WorkspaceID: acme, ProjectID: p, IssueID: from, RelatedID: to, Type: t, CreatedByID: &bob,
			CreatedAt: earlier.Add(time.Duration(n) * time.Minute)}
	}
	l.relations = []domain.Relation{made(0, ops, r.far.ID, id, domain.Duplicate), made(1, web, id, l.mine.ID, domain.BlockedBy),
		made(2, web, id, l.shelved.ID, domain.RelatesTo), made(3, web, r.near.ID, id, domain.BlockedBy),
		made(4, l.lab, l.hidden.ID, id, domain.RelatesTo), made(5, l.attic, l.boxed.ID, id, domain.Duplicate),
		made(6, web, id, l.unseen.ID, domain.Duplicate)}
	rel.relations = l.relations
	l.projects = &relationProjects{log: w.log, projects: []app.VisibleProject{{ID: ops, Role: shared.RoleGuest, OwnOnly: true}}}
	w.auth.answers, w.auth.grants = nil, nil
	w.issues.counts = map[uuid.UUID]app.SubIssueCount{r.near.ID: {All: 2, Own: 1}, l.mine.ID: {All: 4, Own: 3}}
	return app.NewListIssueRelations(app.ListIssueRelationsDeps{Locks: w.locks, Answers: w.answers, Relations: rel, Projects: l.projects, ReadTx: fakeTx{log: w.log}}), w, rel, id, l
}

// Ordinary and historical directories deliberately answer differently.
type relationProjects struct {
	log      *callLog
	projects []app.VisibleProject
}

func (p *relationProjects) Visible(ctx context.Context, wid, actor uuid.UUID) ([]app.VisibleProject, error) {
	return p.projects, p.log.add(ctx, "Visible", wid, actor)
}
func (p *relationProjects) Historical(ctx context.Context, wid, actor uuid.UUID) ([]app.VisibleProject, error) {
	return nil, p.log.add(ctx, "Historical", wid, actor)
}

// The source authorization, ordinary scope, target rows and seen projection all
// share the independent read transaction. Only the source is authorized directly.
func listed(id uuid.UUID, l listing) []string {
	return []string{"Begin", line("GetIssue", id), line("Authorize", alice, domain.ActionRead, acme, web), line("Relations", id),
		line("UnfilteredIssueSummaries", []uuid.UUID{l.far.ID, l.mine.ID, l.shelved.ID, l.near.ID, l.hidden.ID, l.boxed.ID, l.unseen.ID}),
		line("Visible", acme, alice), counted(l.near.ID, l.mine.ID)}
}

// A list of relations (M4 design 3.4, 3.8, 3.10), with listed's calls,
// answers the relations whose other work item alice sees, in the order
// they were made, each as the work item reads it, each other as she sees
// it in its project: mine, which it is blocked by, counted as she sees it
// in ops, her own sub-items; then near, which it blocks, every one of its
// sub-items in web, which is archived but the work item's own. Shelved,
// archived, is not shown, nor boxed, of another archived project, nor
// far, which the guest rule hides from her in ops, nor hidden or unseen,
// of a project she does not see. An archived work item's relations are
// listed as any other's: the same answer, the same calls.
func TestListIssueRelationsListsWhatTheCallerSees(t *testing.T) {
	for _, tt := range []struct {
		name     string
		archived *time.Time // the work item's archiving
	}{{"a work item", nil}, {"an archived work item", &earlier}} {
		t.Run(tt.name, func(t *testing.T) {
			uc, w, _, id, l := newListing()
			w.issues.archivedAt = tt.archived
			got, err := uc.Execute(as(alice), id)
			mine, near := l.mine.IssueSummary, l.near.IssueSummary
			mine.SubIssuesCount, near.SubIssuesCount = 3, 2
			want := []app.IssueRelation{{ID: l.relations[1].ID, Type: domain.BlockedBy, Issue: mine, CreatedAt: l.relations[1].CreatedAt},
				{ID: l.relations[3].ID, Type: domain.Blocking, Issue: near, CreatedAt: l.relations[3].CreatedAt}}
			if err != nil || !reflect.DeepEqual(got, want) {
				t.Errorf("Execute() = %+v, %v; want %+v", got, err, want)
			}
			if calls := listed(id, l); !slices.Equal(w.log.calls, calls) {
				t.Errorf("calls:\n%q\nwant\n%q", w.log.calls, calls)
			}
		})
	}
}

// What refuses a list of relations is what refuses getIssue, before any
// relation is read: a work item not there, or whose project the caller
// does not see, or that the guest rule hides from him, issue.not_found; a
// role that may not read it, forbidden. A read, a decision or a count
// that fails ends it with its failure; a work item without relations has
// none.
func TestListIssueRelationsRefusals(t *testing.T) {
	for _, tt := range []struct {
		name  string
		set   func(w *world, rel *fakeRelations, id uuid.UUID) uuid.UUID // the work item asked for
		want  error
		calls int // of listed's
	}{
		{"no work item", func(*world, *fakeRelations, uuid.UUID) uuid.UUID { return uuid.NewV7() }, domain.ErrIssueNotFound, 2},
		{"a project not seen", func(w *world, _ *fakeRelations, id uuid.UUID) uuid.UUID {
			w.auth.answers = []error{shared.ErrNotVisible}
			return id
		}, domain.ErrIssueNotFound, 3},
		{"another's, to a guest who sees only his own", func(w *world, _ *fakeRelations, id uuid.UUID) uuid.UUID {
			w.auth.grants = []shared.Grant{ownOnly}
			return id
		}, domain.ErrIssueNotFound, 3},
		{"a role not allowed", func(w *world, _ *fakeRelations, id uuid.UUID) uuid.UUID {
			w.auth.answers = []error{shared.Forbidden()}
			return id
		}, shared.Forbidden(), 3},
		{"the source read fails", func(w *world, _ *fakeRelations, id uuid.UUID) uuid.UUID { w.log.fail = "GetIssue"; return id }, errDisk, 2},
		{"the source decision fails", func(w *world, _ *fakeRelations, id uuid.UUID) uuid.UUID { w.log.fail = "Authorize"; return id }, errDisk, 3},
		{"the relations' read fails", func(w *world, _ *fakeRelations, id uuid.UUID) uuid.UUID { w.log.fail = "Relations"; return id }, errDisk, 4},
		{"the others' read fails", func(w *world, _ *fakeRelations, id uuid.UUID) uuid.UUID {
			w.log.fail = "UnfilteredIssueSummaries"
			return id
		}, errDisk, 5},
		{"the projects' read fails", func(w *world, _ *fakeRelations, id uuid.UUID) uuid.UUID { w.log.fail = "Visible"; return id }, errDisk, 6},
		{"the count fails", func(w *world, _ *fakeRelations, id uuid.UUID) uuid.UUID { w.log.fail = "SubIssueCounts"; return id }, errDisk, 7},
		{"no relations", func(_ *world, rel *fakeRelations, id uuid.UUID) uuid.UUID { rel.relations = nil; return id }, nil, 4},
	} {
		t.Run(tt.name, func(t *testing.T) {
			uc, w, rel, id, l := newListing()
			asked := tt.set(w, rel, id)
			got, err := uc.Execute(as(alice), asked)
			if !reflect.DeepEqual(err, tt.want) || len(got) != 0 {
				t.Errorf("Execute() = %+v, %v; want none and %v", got, err, tt.want)
			}
			calls := listed(id, l)[:tt.calls]
			calls[1] = line("GetIssue", asked)
			if !slices.Equal(w.log.calls, calls) {
				t.Errorf("calls:\n%q\nwant\n%q", w.log.calls, calls)
			}
		})
	}
}

func TestRelationListUsesVisibleProjects(t *testing.T) {
	for _, restrictedSource := range []bool{false, true} {
		t.Run(line("source OwnOnly", restrictedSource), func(t *testing.T) {
			u, w, _, id, l := newListing()
			w.issues.issue.By = alice
			// A conflicting ordinary entry must never replace the explicit grant.
			l.projects.projects = append(l.projects.projects, app.VisibleProject{ID: web, Role: shared.RoleGuest, OwnOnly: !restrictedSource})
			if restrictedSource {
				w.auth.grants = []shared.Grant{ownOnly}
			}
			mine := l.mine
			mine.ParentID = &l.far.ID // someone else's parent in the OwnOnly project
			w.issues.others[mine.ID] = mine
			unknown := l.unseen
			unknown.ProjectID, unknown.CreatedByID = ops, nil
			w.issues.others[unknown.ID] = unknown
			got, err := u.Execute(as(alice), id)
			wantLen := 2
			if restrictedSource {
				wantLen = 1 // Near is Bob's; Mine remains in ordinary Ops.
			}
			if err != nil || len(got) != wantLen || got[0].Issue.ID != mine.ID || got[0].Issue.ParentID != nil || got[0].Issue.SubIssuesCount != 3 {
				t.Fatal(got, err)
			}
			if !restrictedSource && (got[1].Issue.ID != l.near.ID || got[1].Issue.SubIssuesCount != 2) {
				t.Fatal("ordinary directory widened/narrowed the source grant", got)
			}
		})
	}
	t.Run("parent error", func(t *testing.T) {
		u, w, _, id, l := newListing()
		mine := l.mine
		mine.ParentID = &l.far.ID
		w.issues.others[mine.ID] = mine
		w.log.fail = line("IssueRefRows", []uuid.UUID{l.far.ID})
		got, err := u.Execute(as(alice), id)
		if err != errDisk || got != nil || w.log.calls[len(w.log.calls)-1] != w.log.fail {
			t.Fatal("parent read error lost", got, err, w.log.calls)
		}
	})
	t.Run("no actor or snapshot failure", func(t *testing.T) {
		u, w, rel, id, l := newListing()
		got, err := u.Execute(context.Background(), id)
		if !reflect.DeepEqual(err, shared.Unauthenticated()) || got != nil || len(w.log.calls) != 0 {
			t.Fatal(got, err, w.log.calls)
		}
		u = app.NewListIssueRelations(app.ListIssueRelationsDeps{Locks: w.locks, Answers: w.answers, Relations: rel, Projects: l.projects, ReadTx: activityReadFailureTx{}})
		got, err = u.Execute(as(alice), id)
		if err != errDisk || got != nil || len(w.log.calls) != 0 {
			t.Fatal(got, err, w.log.calls)
		}
	})
	t.Run("empty ordinary directory retains only source", func(t *testing.T) {
		u, _, _, id, l := newListing()
		l.projects.projects = nil
		got, err := u.Execute(as(alice), id)
		if err != nil || len(got) != 1 || got[0].Issue.ID != l.near.ID {
			t.Fatal(got, err)
		}
	})
}
