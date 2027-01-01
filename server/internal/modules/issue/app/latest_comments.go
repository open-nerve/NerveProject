package app

import (
	"context"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// LatestCommentLister uses a descending, exclusive (created_at,id) keyset.
type LatestCommentLister interface {
	CommentReactionReader
	LatestComments(context.Context, uuid.UUID, *domain.RowCursor, int) ([]domain.Comment, error)
}

type latestFirst struct{ LatestCommentLister }

func (r latestFirst) Comments(ctx context.Context, id uuid.UUID, after *domain.RowCursor, limit int) ([]domain.Comment, error) {
	return r.LatestComments(ctx, id, after, limit)
}

// NewLatestIssueComments shares the normal issue visibility, window, cursor
// and reaction logic. Only the ordered read differs from the REST list.
func NewLatestIssueComments(locks Locks, rows LatestCommentLister, readTx shared.TxManager) *ListIssueComments {
	return NewListIssueComments(ListIssueCommentsDeps{Locks: locks, Comments: latestFirst{rows}, ReadTx: readTx})
}
