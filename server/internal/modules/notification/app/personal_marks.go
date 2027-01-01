package app

import (
	"context"
	"slices"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/notification/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

type MarkRequest struct {
	Operation, Workspace uuid.UUID
	Slug, Kind, Scope    string
	Archived, Snoozed    bool
	ExpiresAt            time.Time
}
type MarkEvidence struct {
	Operation                   uuid.UUID
	Tab, Kind, Scope            string
	Archived, Snoozed, Finished bool
	Marked, Batches             int
}
type PersonalBatchStore interface {
	SelectPersonal(context.Context, ReadBatch) ([]uuid.UUID, error)
	CommitPersonal(context.Context, ReadBatch, []uuid.UUID, MarkRequest, string, int) error
	RemainingPersonal(context.Context, ReadBatch) (int, error)
}
type MarkHooks struct {
	BeforeNextBatch func() error
	Protect         func(context.Context) error
	Receipt         func(context.Context, int) error
}

func (r MarkRequest) tabs() []string {
	switch r.Kind {
	case "all", "mentions":
		return []string{r.Kind}
	case "both":
		return []string{"all", "mentions"}
	}
	return nil
}
func (r MarkRequest) filter(tab string) (domain.Filter, error) {
	t := domain.Tab(tab)
	return domain.NewFilter(domain.FilterValues{Tab: &t, Archived: &r.Archived, Snoozed: &r.Snoozed})
}

func (u *MarkAllRead) start(ctx context.Context, actor shared.Actor, r MarkRequest, write bool) (Inbox, error) {
	var inbox Inbox
	if actor.GrantID == uuid.Nil() || !shared.ProjectScoped(ctx) || len(r.tabs()) == 0 {
		return inbox, shared.ErrNotVisible
	}
	action := domain.ActionNotificationRead
	if write {
		action = domain.ActionNotificationWrite
	}
	err := u.d.ReadTx.WithinTx(ctx, func(ctx context.Context) error {
		i, err := u.d.open(ctx, actor, r.Slug, action)
		if err != nil {
			return err
		}
		if i.WorkspaceID != r.Workspace || len(i.Grants) == 0 {
			return shared.ErrNotVisible
		}
		inbox = i
		return nil
	})
	return inbox, err
}

// Fix one native event cutoff and project set at submission. Per batch,
// first lock only eligible rows with SKIP LOCKED, then protect authority,
// re-read under those guards and persist exactly one immutable receipt.
func (u *MarkAllRead) Personal(ctx context.Context, store PersonalBatchStore, r MarkRequest, h MarkHooks) error {
	if h.BeforeNextBatch == nil || h.Protect == nil || h.Receipt == nil {
		return shared.ErrNotVisible
	}
	actor, err := shared.RequireActor(ctx)
	if err != nil {
		return err
	}
	initial, err := u.start(ctx, actor, r, true)
	if err != nil {
		return err
	}
	tabs := r.tabs()
	total := 0
	for i, tab := range tabs {
		filter, err := r.filter(tab)
		if err != nil {
			return err
		}
		batch := ReadBatch{Inbox: initial, Filter: filter, Limit: markBatch}
		for seq := 1; ; seq++ {
			// Admission of the handoff covers exactly the first batch.
			if i > 0 || seq > 1 {
				if err := h.BeforeNextBatch(); err != nil {
					return err
				}
			}
			var selected []uuid.UUID
			err := u.d.Tx.WithinTx(ctx, func(ctx context.Context) error {
				ids, err := store.SelectPersonal(ctx, batch)
				if err != nil {
					return err
				}
				if err := h.Protect(ctx); err != nil {
					return err
				}
				current, err := u.d.open(ctx, actor, r.Slug, domain.ActionNotificationWrite)
				if err != nil {
					return err
				}
				if current.WorkspaceID != initial.WorkspaceID || !sameGrants(current.Grants, initial.Grants) || !current.Now.Before(r.ExpiresAt) {
					return shared.ErrNotVisible
				}
				if err := store.CommitPersonal(ctx, batch, ids, r, tab, seq); err != nil {
					return err
				}
				selected = ids
				if i == len(tabs)-1 && len(ids) < markBatch {
					return h.Receipt(ctx, total+len(ids))
				}
				return nil
			})
			if err != nil {
				return err
			}
			total += len(selected)
			if len(selected) < markBatch {
				break
			}
			batch.After = selected[len(selected)-1]
		}
	}
	return nil
}

func sameGrants(a, b []shared.ProjectGrant) bool {
	byProject := func(x, y shared.ProjectGrant) int { return x.ProjectID.Compare(y.ProjectID) }
	return slices.Equal(slices.SortedFunc(slices.Values(a), byProject), slices.SortedFunc(slices.Values(b), byProject))
}

func (u *MarkAllRead) Remaining(ctx context.Context, store PersonalBatchStore, r MarkRequest) (map[string]int, error) {
	actor, err := shared.RequireActor(ctx)
	if err != nil {
		return nil, err
	}
	counts := map[string]int{}
	err = u.d.ReadTx.WithinTx(ctx, func(ctx context.Context) error {
		current, err := u.start(ctx, actor, r, false)
		if err != nil {
			return err
		}
		for _, tab := range r.tabs() {
			filter, err := r.filter(tab)
			if err != nil {
				return err
			}
			n, err := store.RemainingPersonal(ctx, ReadBatch{Inbox: current, Filter: filter})
			if err != nil {
				return err
			}
			counts[tab] = n
		}
		return nil
	})
	return counts, err
}
