package app

import (
	"context"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue/domain"
)

// writeDescriptionActivity records that s's caller changed the description,
// after any title row and before later fields. A save on top of his own last
// one, no other activity between them, moves that row to s's moment, so that
// a page saving as he types writes one row.
func writeDescriptionActivity(ctx context.Context, store DescriptionActivityStore, s stamp) error {
	latest, found, err := store.LatestActivity(ctx, s.issue)
	if err != nil {
		return err
	}
	if found && latest.ActorID != nil && *latest.ActorID == s.by && latest.Activity.OfDescription() {
		return store.MergeDescriptionActivity(ctx, DescriptionActivityMerge{ID: latest.ID, By: s.by, At: s.at})
	}
	return store.InsertActivities(ctx, s.activity([]domain.Activity{domain.DescriptionActivity()}))
}
