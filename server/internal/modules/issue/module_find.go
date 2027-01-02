package issue

import (
	"context"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue/app"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

type issueQueries struct {
	brief     app.IssueBrief
	search    *app.SearchIssues
	member    *app.ListMemberIssues
	project   *app.ListIssues
	workspace *app.ListWorkspaceIssues
}

type FindRow struct {
	Project, ID         uuid.UUID
	Number              int
	Name, Priority, Due string
	UpdatedAt           time.Time
}

type FindPage struct {
	Items []FindRow
	Total int64
	After string
}

// Find uses the same four instances as the REST adapter. The only extra
// input is a narrowing project boundary on the authenticated context.
func (m *Module) Find(ctx context.Context, slug string, project, person uuid.UUID, raw map[string][]string) (FindPage, error) {
	a, err := shared.RequireActor(ctx)
	if err != nil || a.GrantID == uuid.Nil() {
		return FindPage{}, shared.ErrNotVisible
	}
	u := m.work.queries
	var page app.IssueListPage
	switch {
	case raw["q"] != nil:
		page.Data, err = u.search.Execute(ctx, slug, raw)
	case person != uuid.Nil():
		page, err = u.member.Execute(ctx, slug, person, raw)
	case project != uuid.Nil():
		page, err = u.project.Execute(ctx, project, raw)
	default:
		page, err = u.workspace.Execute(ctx, slug, raw)
	}
	if err != nil {
		return FindPage{}, err
	}
	out := FindPage{Total: page.Total, After: page.NextCursor}
	for _, i := range page.Data {
		r := FindRow{Project: i.ProjectID, ID: i.ID, Number: i.SequenceID, Name: i.Name, Priority: string(i.Priority), UpdatedAt: i.UpdatedAt}
		if i.TargetDate != nil {
			r.Due = i.TargetDate.String()
		}
		out.Items = append(out.Items, r)
	}
	return out, nil
}

type BriefRange = app.BriefRange
type BriefGroup = app.BriefGroup

func (m *Module) ReadBrief(ctx context.Context, in BriefRange) ([]BriefGroup, error) {
	return m.work.queries.brief.Execute(ctx, in)
}
