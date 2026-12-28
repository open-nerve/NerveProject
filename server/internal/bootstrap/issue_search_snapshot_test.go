package bootstrap

import (
	"context"
	"fmt"
	"slices"
	"testing"
	"uuid"

	issueapp "github.com/open-nerve/NerveProject/server/internal/modules/issue/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/issue/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// Reuse the existing second-connection/channel helper; only its result shape
// is adapted. Every actual port observes PID, RR and RO on its caller's ctx.
func interleaveSearch(t *testing.T, w issueWorld, p *listSnapshotProbe, raw map[string][]string, writes []listSnapshotWrite) []domain.IssueSummary {
	t.Helper()
	u := snapshotSearchUseCase(w, p)
	page := interleaveList(t, w, p, "walt", func(ctx context.Context) (issueapp.IssueListPage, error) {
		rows, err := u.Execute(ctx, "acme", raw)
		return issueapp.IssueListPage{Data: rows}, err
	}, writes)
	return page.Data
}
func TestSearchReadSnapshot(t *testing.T) {
	t.Parallel()
	t.Run("scope source rows and seen", func(t *testing.T) {
		w := newIssueWorld(t)
		w.makeMember(t, "walt", w.web, shared.RoleMember)
		other := createdProject(t, w.contract, w.base, w.tokens["alice"], "acme", "Other", "OTHER")
		w.makeMember(t, "walt", other, shared.RoleMember)
		source := w.newWorkItemBy(t, "walt", w.web, `{"name":"Source"}`)
		parent := w.newWorkItemBy(t, "bob", w.web, `{"name":"Parent"}`)
		target := w.newWorkItemBy(t, "walt", w.web, fmt.Sprintf(`{"name":"Pick","parent_id":%q}`, parent))
		w.newWorkItemBy(t, "walt", w.web, fmt.Sprintf(`{"name":"Child","parent_id":%q}`, target))
		w.newWorkItemBy(t, "bob", w.web, fmt.Sprintf(`{"name":"Child","parent_id":%q}`, target))
		outside := w.newWorkItemIn(t, other, `{"name":"Pick"}`)
		insertIssueLink(t, w.pool, itemPlace{w.acme, w.web, target}, "https://example.com/old", columns{"created_by_id": w.ids["bob"]})
		listSeedSQL(t, w, "UPDATE project_members SET role=5 WHERE project_id=$1 AND member_id=$2", w.web, w.ids["walt"])
		p := newListProbe(w, "visible")
		raw := map[string][]string{"q": {"Pick"}, "for": {"relation"}, "issue_id": {source.String()}}
		old := interleaveSearch(t, w, p, raw, []listSnapshotWrite{
			func(t testing.TB, db rowWriter) {
				insertIssueLink(t, db, itemPlace{w.acme, w.web, target}, "https://example.com/new", columns{"created_by_id": w.ids["bob"]})
			},
			changing("UPDATE project_members SET role=15 WHERE project_id=$1 AND member_id=$2", w.web, w.ids["walt"]),
			changing("UPDATE project_members SET is_active=false WHERE project_id=$1 AND member_id=$2", other, w.ids["walt"]),
			changing("UPDATE issues SET parent_id=$2,name='Pick changed' WHERE id=$1", target, source),
			func(t testing.TB, db rowWriter) {
				insertIssue(t, db, uuid.NewV7(), issuePlace{w.acme, w.web, w.todo}, 9000, "Child", columns{"parent_id": target, "created_by_id": w.ids["bob"]})
			},
		})
		checkSearchIDs(t, old, outside, target)
		if old[1].ParentID != nil || old[1].SubIssuesCount != 1 || old[1].Name != "Pick" || old[1].LinkCount != 1 {
			t.Fatal("mixed old scope/seen", old)
		}
		wantSteps := []string{"workspace", "auth", "visible", "source", "identifiers", "rows", "counts", "parents"}
		if !slices.Equal(p.steps, wantSteps) {
			t.Fatal("missing or repeated snapshot stage", p.steps, wantSteps)
		}
		next := searchExecute(t, w, "walt", raw)
		checkSearchIDs(t, next, target)
		if next[0].ParentID == nil || *next[0].ParentID != source || next[0].SubIssuesCount != 3 || next[0].Name != "Pick changed" || next[0].LinkCount != 2 {
			t.Fatal("next snapshot missed committed scope/seen", next)
		}
	})
	t.Run("live relation committed after directory", func(t *testing.T) {
		w := newIssueWorld(t)
		w.makeMember(t, "walt", w.web, shared.RoleMember)
		source := w.newWorkItemBy(t, "walt", w.web, `{"name":"Source"}`)
		target := w.newWorkItemIn(t, w.web, `{"name":"Pick"}`)
		raw := map[string][]string{"q": {"Pick"}, "for": {"relation"}, "issue_id": {source.String()}}
		p := newListProbe(w, "visible")
		old := interleaveSearch(t, w, p, raw, []listSnapshotWrite{func(t testing.TB, db rowWriter) {
			insertIssueRelation(t, db, itemPlace{w.acme, w.web, target}, source, "blocked_by")
		}})
		checkSearchIDs(t, old, target)
		checkSearchIDs(t, searchExecute(t, w, "walt", raw))
	})
}
