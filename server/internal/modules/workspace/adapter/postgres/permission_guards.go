package postgresadapter

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/open-nerve/NerveProject/server/internal/modules/workspace/adapter/postgres/gen"
	"github.com/open-nerve/NerveProject/server/internal/modules/workspace/app"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

func (s *Store) OAuthMembership(ctx context.Context, workspaceID, userID uuid.UUID) (app.ActiveMembership, bool, error) {
	r, err := s.queries(ctx).OAuthMembership(ctx, gen.OAuthMembershipParams{WorkspaceID: workspaceID, UserID: userID})
	if errors.Is(err, pgx.ErrNoRows) {
		return app.ActiveMembership{}, false, nil
	}
	if err != nil {
		return app.ActiveMembership{}, false, err
	}
	return membership(r), true, nil
}

func (s *Store) OAuthWorkspaces(ctx context.Context, userID uuid.UUID) ([]app.ActiveMembership, error) {
	rows, err := s.queries(ctx).OAuthWorkspaces(ctx, userID)
	if err != nil {
		return nil, err
	}
	out := make([]app.ActiveMembership, len(rows))
	for i, r := range rows {
		out[i] = membership(gen.OAuthMembershipRow(r))
	}
	return out, nil
}

func membership(r gen.OAuthMembershipRow) app.ActiveMembership {
	return app.ActiveMembership{WorkspaceID: r.WorkspaceID, Name: r.Name, Slug: r.Slug, Role: shared.Role(r.Role), Epoch: r.MembershipEpoch}
}

func (s *Store) PermissionUsersForWorkspace(ctx context.Context, id uuid.UUID) ([]uuid.UUID, error) {
	return s.queries(ctx).PermissionUsersForWorkspace(ctx, id)
}

func (d *Directory) ProtectChanges(ctx context.Context, workspaceID uuid.UUID, users []uuid.UUID) error {
	return d.store.ProtectMemberships(ctx, app.ChangedMembers(workspaceID, users))
}

// ProtectMemberships takes locks only inside its caller's transaction.
// Batch only adjacent keys in the same mode. Grouping by mode first would
// reverse lock order for overlapping changes to different accounts.
func (s *Store) ProtectMemberships(ctx context.Context, locks []app.PermissionLock) error {
	if err := ctx.Err(); err != nil {
		return err
	}
	if _, ok := postgres.Tx(ctx); !ok {
		return fmt.Errorf("permission locks require a transaction")
	}
	ordered, err := app.OrderedPermissions(locks)
	if err != nil {
		return err
	}
	q := s.queries(ctx)
	for len(ordered) > 0 {
		first := ordered[0]
		var users []uuid.UUID
		for _, item := range ordered {
			if item.WorkspaceID != first.WorkspaceID || item.Exclusive != first.Exclusive {
				break
			}
			users = append(users, item.UserID)
		}
		if err := lockGroup(ctx, q, first, users); err != nil {
			return err
		}
		ordered = ordered[len(users):]
	}
	return nil
}

// lockGroup batches only established keys. With established A and absent B,
// inserting B before waiting on A inverts the order against a writer which
// already holds A and still needs B. The count is only a batching hint.
// Every batch must still return exactly the requested rows under lock.
func lockGroup(ctx context.Context, q *gen.Queries, first app.PermissionLock, users []uuid.UUID) error {
	if len(users) > 1 {
		complete, err := q.HavePermissionGuards(ctx, gen.HavePermissionGuardsParams{WorkspaceID: first.WorkspaceID, UserIds: users})
		if err != nil {
			return err
		}
		if !complete {
			for i := range users {
				if err := lockRows(ctx, q, first, users[i:i+1]); err != nil {
					return err
				}
			}
			return nil
		}
	}
	return lockRows(ctx, q, first, users)
}

func lockRows(ctx context.Context, q *gen.Queries, first app.PermissionLock, users []uuid.UUID) error {
	ids := gen.LockPermissionGuardsParams{WorkspaceID: first.WorkspaceID, UserIds: users}
	take := func() ([]uuid.UUID, error) {
		if first.Exclusive {
			return q.LockPermissionGuards(ctx, ids)
		}
		return q.SharePermissionGuards(ctx, gen.SharePermissionGuardsParams(ids))
	}
	held, err := take()
	if err != nil {
		return err
	}
	if len(held) == 0 && len(users) == 1 {
		if err := q.EnsurePermissionGuard(ctx, gen.EnsurePermissionGuardParams{WorkspaceID: first.WorkspaceID, UserID: users[0]}); err != nil {
			return err
		}
		held, err = take()
		if err != nil {
			return err
		}
	}
	if !slices.Equal(users, held) {
		return fmt.Errorf("permission lock: a required guard is missing")
	}
	return nil
}
