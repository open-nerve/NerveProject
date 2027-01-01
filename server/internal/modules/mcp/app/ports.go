package app

import (
	"context"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/mcp/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// IssuePort is the delegated view of the native commands. The caller
// supplies the authenticated actor in ctx and the single target decided
// for this operation. None of the scope fields are tool arguments.
type IssuePort interface {
	ReadByKey(ctx context.Context, scope WorkScope, slug, key string) (WorkSummary, error)
	PatchIssue(ctx context.Context, scope WorkScope, id uuid.UUID, patch WorkPatch) (WorkResult, error)
	PostComment(ctx context.Context, scope WorkScope, id uuid.UUID, text string) (NoteResult, error)
}

// WorkScope can only narrow the native actor's rights.
type WorkScope struct {
	actor                  shared.Actor
	binding                domain.Binding
	target                 domain.Limit
	right                  string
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

func (s WorkScope) allows(ctx context.Context, right string, keys ...string) bool {
	a, err := shared.RequireActor(ctx)
	if err != nil || a != s.actor || a.UserID != s.binding.User || s.right != right ||
		s.WorkspaceID != s.binding.Workspace || s.ProjectID != s.target.Project || s.target.OwnOnly && !s.OwnOnly {
		return false
	}
	for _, key := range keys {
		if !s.target.Keys[right+":"+key] {
			return false
		}
	}
	return s.target.Keys[right]
}

func (s WorkScope) CanRead(ctx context.Context) bool { return s.allows(ctx, "R.issue", "issue") }
func (s WorkScope) CanComment(ctx context.Context) bool {
	return s.allows(ctx, "D.add", "action", "issue", "text")
}
func (s WorkScope) CanPatch(ctx context.Context, p WorkPatch) bool {
	keys := []string{"issue", "changes"}
	if p.Priority != nil {
		keys = append(keys, "changes.priority")
	}
	if p.AddAssigneeIDs != nil {
		keys = append(keys, "changes.assignees_add")
	}
	if p.TargetDate != nil || p.SetTargetDate {
		keys = append(keys, "changes.due")
	}
	if p.SetTargetDate && p.TargetDate == nil {
		keys = append(keys, "changes.clear")
	}
	return len(keys) > 2 && s.allows(ctx, "W.update", keys...)
}
