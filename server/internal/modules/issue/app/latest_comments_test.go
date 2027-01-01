package app_test

import (
	"context"
	"slices"
	"testing"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/issue/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

type recentReader struct{ *fakeComments }

func (r recentReader) LatestComments(ctx context.Context, id uuid.UUID, after *domain.RowCursor, limit int) ([]domain.Comment, error) {
	r.after, r.limit = after, limit
	return r.listed, nil
}

func TestLatestCommentsBoundedAndAuthorized(t *testing.T) {
	_, w, f, id := newComment()
	f.listed = []domain.Comment{{ID: alice, CreatedAt: clockNow}, {ID: bob, CreatedAt: clockNow}, {ID: uuid.NewV7(), CreatedAt: earlier}}
	u := app.NewLatestIssueComments(w.locks, recentReader{f}, fakeTx{log: w.log})
	size := 2
	out, err := u.Execute(as(alice), id, &size, nil)
	if err != nil || f.limit != 3 || len(out.Data) != 2 || !slices.Equal(f.reactionIDs, []uuid.UUID{alice, bob}) || out.NextCursor == "" {
		t.Fatal("unbounded, no cursor or leaked extra reaction", err)
	}
	f.listed = nil
	if _, err := u.Execute(as(alice), id, &size, &out.NextCursor); err != nil || f.after == nil || f.after.ID != bob || !f.after.At.Equal(clockNow) {
		t.Fatal("wrong continuation", err)
	}
	f.limit = 0
	w.auth.calls = 0
	w.auth.answers = []error{shared.ErrNotVisible}
	if _, err := u.Execute(as(alice), id, &size, nil); err == nil || f.limit != 0 {
		t.Fatal("row read without permission")
	}
}
