package issue

import (
	"context"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue/app"
)

// Values shared with callers expose no repositories, domain objects or
// HTTP types. The commands themselves are the ones registered with HTTP.
type (
	WorkScope   = app.WorkScope
	WorkSummary = app.WorkSummary
	WorkPatch   = app.WorkPatch
	WorkResult  = app.WorkResult
	NoteResult  = app.NoteResult
)
type workItems struct {
	queries  issueQueries
	latest   *app.ListIssueComments
	profiles app.PublicProfiles
	states   app.StateCatalog
	read     *app.GetIssueByIdentifier
	patch    *app.UpdateIssue
	comment  *app.CreateIssueComment
}

func (m *Module) ReadByKey(ctx context.Context, s WorkScope, slug, key string) (WorkSummary, error) {
	return m.work.read.ReadByKey(ctx, s, slug, key)
}

func (m *Module) PatchIssue(ctx context.Context, s WorkScope, id uuid.UUID, p WorkPatch) (WorkResult, error) {
	return m.work.patch.PatchIssue(ctx, s, id, p)
}

func (m *Module) PostComment(ctx context.Context, s WorkScope, id uuid.UUID, text string) (NoteResult, error) {
	return m.work.comment.PostComment(ctx, s, id, text)
}
