package app

import (
	"context"
	"html"
	"strings"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// WorkScope can only narrow the native actor's rights.
type WorkScope struct {
	WorkspaceID, ProjectID uuid.UUID
	OwnOnly                bool
}

// WorkSummary contains current, visible facts only. It deliberately
// excludes raw rich text, parents, intake, history and linked entities.
type WorkSummary struct {
	ID, ProjectID, WorkspaceID, StateID uuid.UUID
	Name, Priority                      string
	SequenceID                          int
	AssigneeIDs                         []uuid.UUID
	Subscribed                          bool
	UpdatedAt                           time.Time
	TargetDate                          *shared.Date
}

// WorkPatch distinguishes absent, explicit clear and a date. Assignees
// are added under lock, never replaced from an earlier snapshot.
type WorkPatch struct {
	Priority       *string
	AddAssigneeIDs *[]uuid.UUID
	SetTargetDate  bool
	TargetDate     *shared.Date
}

// WorkResult reports the actual effect under the native write lock.
type WorkResult struct {
	Before, After WorkSummary
	Changed       bool
}

// NoteResult describes the stored comment after sanitization.
type NoteResult struct {
	ID, IssueID uuid.UUID
	Text        string
	CreatedAt   time.Time
}

func (s WorkScope) includes(t shared.Target) bool {
	return s.WorkspaceID != uuid.Nil() && s.ProjectID != uuid.Nil() && s.WorkspaceID == t.WorkspaceID &&
		(t.ProjectID == uuid.Nil() || s.ProjectID == t.ProjectID)
}

func workSummary(i domain.Issue) WorkSummary {
	return WorkSummary{
		ID: i.ID, ProjectID: i.ProjectID, WorkspaceID: i.WorkspaceID, StateID: i.StateID,
		Name: i.Name, Priority: string(i.Priority), SequenceID: i.SequenceID, AssigneeIDs: i.AssigneeIDs,
		Subscribed: i.Subscribed, UpdatedAt: i.UpdatedAt, TargetDate: i.TargetDate,
	}
}

// The value receivers below bind the scope to this invocation alone.
// HTTP and concurrent delegated calls keep their own authorization.
func (u GetIssueByIdentifier) ReadByKey(ctx context.Context, s WorkScope, slug, key string) (WorkSummary, error) {
	u.d.Locks.scope = &s
	i, err := u.Execute(ctx, slug, key)
	return workSummary(i), err
}

func (u UpdateIssue) PatchIssue(ctx context.Context, s WorkScope, id uuid.UUID, p WorkPatch) (WorkResult, error) {
	u.d.Locks.scope = &s
	// HTTP checks the date shape before invoking Execute. A typed
	// caller can still supply an unset date or a day outside its range.
	if p.TargetDate != nil {
		if _, err := shared.ParseDate(p.TargetDate.String()); !p.SetTargetDate || err != nil {
			return WorkResult{}, shared.Invalid(shared.FieldError{Field: "target_date", Code: shared.FieldInvalidFormat, Message: "must be a date in YYYY-MM-DD form or null"})
		}
	}
	var result WorkResult
	u.effect = &result
	patch := domain.IssuePatch{Priority: (*domain.Priority)(p.Priority), AddAssigneeIDs: p.AddAssigneeIDs, SetTargetDate: p.SetTargetDate, TargetDate: p.TargetDate}
	after, err := u.Execute(ctx, id, patch)
	if err != nil {
		return WorkResult{}, err
	}
	result.After = workSummary(after)
	return result, nil
}

func (u CreateIssueComment) PostComment(ctx context.Context, s WorkScope, id uuid.UUID, text string) (NoteResult, error) {
	u.d.Locks.scope = &s
	body := "<p>" + strings.ReplaceAll(html.EscapeString(text), "\n", "<br>") + "</p>"
	c, err := u.Execute(ctx, id, domain.NewComment{HTML: body})
	if err != nil {
		return NoteResult{}, err
	}
	return NoteResult{ID: c.ID, IssueID: c.IssueID, Text: c.Text, CreatedAt: c.CreatedAt}, nil
}
