package bootstrap

import (
	"context"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue"
	"github.com/open-nerve/NerveProject/server/internal/modules/mcp"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// mcpIssuePort adapts only the values offered by the two module roots.
// Calls retain the original actor, transaction and request deadline.
type mcpIssuePort struct{ issues *issue.Module }

var _ mcp.IssuePort = mcpIssuePort{}

func (p mcpIssuePort) ReadByKey(ctx context.Context, s mcp.WorkScope, slug, key string) (mcp.WorkSummary, error) {
	if !s.CanRead(ctx) {
		return mcp.WorkSummary{}, shared.ErrNotVisible
	}
	item, err := p.issues.ReadByKey(ctx, nativeWorkScope(s), slug, key)
	return mcp.WorkSummary(item), err
}
func (p mcpIssuePort) PatchIssue(ctx context.Context, s mcp.WorkScope, id uuid.UUID, patch mcp.WorkPatch) (mcp.WorkResult, error) {
	if !s.CanPatch(ctx, patch) {
		return mcp.WorkResult{}, shared.ErrNotVisible
	}
	result, err := p.issues.PatchIssue(ctx, nativeWorkScope(s), id, issue.WorkPatch(patch))
	return mcp.WorkResult{Before: mcp.WorkSummary(result.Before), After: mcp.WorkSummary(result.After), Changed: result.Changed}, err
}
func (p mcpIssuePort) PostComment(ctx context.Context, s mcp.WorkScope, id uuid.UUID, text string) (mcp.NoteResult, error) {
	if !s.CanComment(ctx) {
		return mcp.NoteResult{}, shared.ErrNotVisible
	}
	note, err := p.issues.PostComment(ctx, nativeWorkScope(s), id, text)
	return mcp.NoteResult(note), err
}

func nativeWorkScope(s mcp.WorkScope) issue.WorkScope {
	return issue.WorkScope{WorkspaceID: s.WorkspaceID, ProjectID: s.ProjectID, OwnOnly: s.OwnOnly}
}
