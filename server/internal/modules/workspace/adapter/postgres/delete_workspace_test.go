package postgresadapter_test

import (
	"context"
	"errors"
	"log/slog"
	"slices"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5/pgxpool"

	postgresadapter "github.com/open-nerve/NerveProject/server/internal/modules/workspace/adapter/postgres"
	"github.com/open-nerve/NerveProject/server/internal/modules/workspace/app"
	"github.com/open-nerve/NerveProject/server/internal/platform/clock/clocktest"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// deletion is a row's audit columns after a deletion, as the tests read
// them.
type deletion struct {
	deletedAt *time.Time
	updatedAt time.Time
	updatedBy *uuid.UUID
}

// deletions reads the audit columns of the rows sql selects (id first),
// keyed by id.
func deletions(t *testing.T, pool *pgxpool.Pool, sql string, args ...any) map[uuid.UUID]deletion {
	t.Helper()
	rows, err := pool.Query(context.Background(), sql, args...)
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	out := map[uuid.UUID]deletion{}
	for rows.Next() {
		var id uuid.UUID
		var d deletion
		if err := rows.Scan(&id, &d.deletedAt, &d.updatedAt, &d.updatedBy); err != nil {
			t.Fatal(err)
		}
		out[id] = d
	}
	if err := rows.Err(); err != nil {
		t.Fatal(err)
	}
	return out
}

// deletedAtBy reports whether d was deleted at when by by.
func (d deletion) deletedAtBy(when time.Time, by uuid.UUID) bool {
	return d.deletedAt != nil && d.deletedAt.Equal(when) && d.updatedAt.Equal(when) && d.updatedBy != nil && *d.updatedBy == by
}

// deleteRows runs the store's part of a workspace's deletion, of the
// workspace's own rows, in the use case's order (M3 design 3.6, M4 design
// 3.5), on the workspace id, by the account by at now: the lock of its
// invitations, then the four steps, the invitations' on those it locked;
// the first that fails stops it.
func deleteRows(ctx context.Context, s *postgresadapter.Store, id, by uuid.UUID, now time.Time) error {
	invitations, err := s.LockWorkspaceInvitations(ctx, id)
	if err != nil {
		return err
	}
	for _, step := range []func() error{
		func() error { return s.DeleteWorkspace(ctx, id, by, now) },
		func() error { return s.DeleteInvitations(ctx, invitations, by, now) },
		func() error { return s.DeleteWorkspaceMembers(ctx, id, by, now) },
		func() error { return s.DeleteWorkspacePreferences(ctx, id, by, now) },
	} {
		if err := step(); err != nil {
			return err
		}
	}
	return nil
}

// The four steps, in one transaction, soft-delete the workspace, every
// invitation to it, pending or declined, every membership of it, active or
// not, and every member's settings in it, at the same moment and by the
// same account; an invitation, a membership and a settings row deleted
// before keep their time, and another workspace keeps everything. Running
// the steps again changes nothing, nobody's last_workspace_id is cleared,
// and the slug is free again.
func TestDeletingAWorkspaceSoftDeletesItsRows(t *testing.T) {
	s, pool := newStore(t)
	alice, bob, carol := newAccount(t, pool, "alice@corp.com"), newAccount(t, pool, "bob@corp.com"), newAccount(t, pool, "carol@corp.com")
	dave := newAccount(t, pool, "dave@corp.com")
	acme, beta := newWorkspace(t, s, "Acme", "acme", alice), newWorkspace(t, s, "Beta", "beta", alice)
	join(t, s, acme.ID, bob, shared.RoleMember)
	join(t, s, acme.ID, carol, shared.RoleGuest)
	join(t, s, acme.ID, dave, shared.RoleMember)
	exec(t, pool, "UPDATE workspace_members SET is_active = false WHERE member_id = $1", carol)
	join(t, s, beta.ID, bob, shared.RoleMember)
	for _, r := range []app.PreferencesRow{
		{ID: uuid.NewV7(), WorkspaceID: acme.ID, UserID: alice, Now: now}, {ID: uuid.NewV7(), WorkspaceID: acme.ID, UserID: bob, Now: now},
		{ID: uuid.NewV7(), WorkspaceID: acme.ID, UserID: carol, Now: now}, {ID: uuid.NewV7(), WorkspaceID: beta.ID, UserID: alice, Now: now},
	} {
		upsert(t, s, r)
	}
	invite(t, s, acme.ID, "erin@corp.com", shared.RoleMember, alice)
	declined := invite(t, s, acme.ID, "frank@corp.com", shared.RoleGuest, alice)
	accepted := invite(t, s, acme.ID, "gina@corp.com", shared.RoleGuest, alice)
	invite(t, s, beta.ID, "erin@corp.com", shared.RoleMember, alice)
	earlier := now.Add(-time.Hour)
	exec(t, pool, "UPDATE workspace_member_invites SET responded_at = $1 WHERE id = $2", earlier, declined.ID)
	exec(t, pool, "UPDATE workspace_member_invites SET responded_at = $1, deleted_at = $1 WHERE id = $2", earlier, accepted.ID)
	exec(t, pool, "UPDATE workspace_user_properties SET deleted_at = $1 WHERE user_id = $2", earlier, carol)
	exec(t, pool, "UPDATE workspace_members SET deleted_at = $1 WHERE member_id = $2", earlier, dave)
	later := now.Add(time.Hour)
	// alice and bob last landed in acme: the deletion leaves it (M3 design
	// 3.14), the landing rule skips a workspace the caller cannot list.
	exec(t, pool, "INSERT INTO profiles (id, user_id, last_workspace_id) VALUES ($1, $2, $3), ($4, $5, $3)",
		uuid.NewV7(), alice, acme.ID, uuid.NewV7(), bob)

	err := postgres.NewTxManager(pool, 2*time.Second).WithinTx(pgtest.Soon(t), func(ctx context.Context) error {
		return deleteRows(ctx, s, acme.ID, bob, later)
	})
	if err != nil {
		t.Fatal(err)
	}
	// Once more, by alice an hour later: nothing is left undeleted, so every
	// row keeps bob's deletion.
	if err := deleteRows(pgtest.Soon(t), s, acme.ID, alice, later.Add(time.Hour)); err != nil {
		t.Fatal(err)
	}

	for what, rows := range map[string]map[uuid.UUID]deletion{
		"acme": deletions(t, pool, "SELECT id, deleted_at, updated_at, updated_by_id FROM workspaces WHERE id = $1", acme.ID),
		"members": deletions(t, pool, `SELECT id, deleted_at, updated_at, updated_by_id FROM workspace_members
			WHERE workspace_id = $1 AND member_id <> $2`, acme.ID, dave),
		"settings": deletions(t, pool, `SELECT id, deleted_at, updated_at, updated_by_id FROM workspace_user_properties
			WHERE workspace_id = $1 AND user_id <> $2`, acme.ID, carol),
		"invitations": deletions(t, pool, `SELECT id, deleted_at, updated_at, updated_by_id FROM workspace_member_invites
			WHERE workspace_id = $1 AND id <> $2`, acme.ID, accepted.ID),
	} {
		want := map[string]int{"acme": 1, "members": 3, "settings": 2, "invitations": 2}[what]
		if len(rows) != want {
			t.Errorf("%s: %d rows, want %d", what, len(rows), want)
		}
		for id, d := range rows {
			if !d.deletedAtBy(later, bob) {
				t.Errorf("%s %s: %+v, want deleted at %v by bob", what, id, d, later)
			}
		}
	}
	var active []bool
	if err := pool.QueryRow(context.Background(), `SELECT array_agg(is_active ORDER BY is_active) FROM workspace_members
		WHERE workspace_id = $1 AND member_id <> $2`, acme.ID, dave).Scan(&active); err != nil || len(active) != 3 || active[0] || !active[1] || !active[2] {
		t.Errorf("is_active of acme's members: %v, %v; want false, true, true as they were", active, err)
	}
	var carolDeleted, daveDeleted, ginaDeleted time.Time
	if err := pool.QueryRow(context.Background(), `SELECT (SELECT deleted_at FROM workspace_user_properties WHERE user_id = $1),
		(SELECT deleted_at FROM workspace_members WHERE member_id = $2), (SELECT deleted_at FROM workspace_member_invites WHERE id = $3)`,
		carol, dave, accepted.ID).Scan(&carolDeleted, &daveDeleted, &ginaDeleted); err != nil || !carolDeleted.Equal(earlier) ||
		!daveDeleted.Equal(earlier) || !ginaDeleted.Equal(earlier) {
		t.Errorf("carol's settings deleted at %v, dave's membership at %v, gina's accepted invitation at %v, %v; want %v, as before",
			carolDeleted, daveDeleted, ginaDeleted, err, earlier)
	}
	var respondedAt time.Time
	if err := pool.QueryRow(context.Background(), "SELECT responded_at FROM workspace_member_invites WHERE id = $1", declined.ID).
		Scan(&respondedAt); err != nil || !respondedAt.Equal(earlier) {
		t.Errorf("frank's declined invitation responded at %v, %v; want %v, as before", respondedAt, err, earlier)
	}
	betaRows := deletions(t, pool, `
		SELECT id, deleted_at, updated_at, updated_by_id FROM workspaces WHERE id = $1
		UNION ALL SELECT id, deleted_at, updated_at, updated_by_id FROM workspace_members WHERE workspace_id = $1
		UNION ALL SELECT id, deleted_at, updated_at, updated_by_id FROM workspace_user_properties WHERE workspace_id = $1
		UNION ALL SELECT id, deleted_at, updated_at, updated_by_id FROM workspace_member_invites WHERE workspace_id = $1`, beta.ID)
	if len(betaRows) != 5 {
		t.Errorf("beta's rows: %d, want 5: the workspace, alice's and bob's memberships, alice's settings, erin's invitation", len(betaRows))
	}
	for id, d := range betaRows {
		if d.deletedAt != nil || !d.updatedAt.Equal(now) {
			t.Errorf("beta's row %s: %+v, want it untouched", id, d)
		}
	}
	var landing int
	if err := pool.QueryRow(context.Background(), "SELECT count(*) FROM profiles WHERE last_workspace_id = $1", acme.ID).
		Scan(&landing); err != nil || landing != 2 {
		t.Errorf("profiles still landing in acme: %d, %v; want alice's and bob's, as before", landing, err)
	}
	if _, err := s.WorkspaceBySlug(context.Background(), "acme"); !errors.Is(err, app.ErrNotFound) {
		t.Errorf("WorkspaceBySlug(acme) after the deletion: %v, want app.ErrNotFound", err)
	}
	newWorkspace(t, s, "Acme again", "acme", bob)
}

// Every step of a workspace's deletion runs on its transaction's
// connection (M3 design 3.6 convention 2), the invitations' lock and delete
// among them (ruling G-1). On a pool of one connection, which the
// transaction holds, a statement sent through the pool would wait for a
// second connection until the context's 5-second deadline, and the
// deletion would fail. The four steps complete, and acme, alice's
// membership and settings, and the invitations to carol and dave are
// deleted at the deletion's moment, by its account.
func TestADeletionsStepsRunOnTheTransactionsConnection(t *testing.T) {
	s, pool := newStoreWithConns(t, 1)
	alice := newAccount(t, pool, "alice@corp.com")
	acme := newWorkspace(t, s, "Acme", "acme", alice)
	upsert(t, s, app.PreferencesRow{ID: uuid.NewV7(), WorkspaceID: acme.ID, UserID: alice, Now: now})
	invite(t, s, acme.ID, "carol@corp.com", shared.RoleGuest, alice)
	invite(t, s, acme.ID, "dave@corp.com", shared.RoleMember, alice)
	later := now.Add(time.Hour)

	err := postgres.NewTxManager(pool, 2*time.Second).WithinTx(pgtest.Soon(t), func(ctx context.Context) error {
		return deleteRows(ctx, s, acme.ID, alice, later)
	})

	if err != nil {
		t.Fatalf("the deletion's steps on a pool of one connection = %v; want them done on the transaction's connection", err)
	}
	rows := deletions(t, pool, `
		SELECT id, deleted_at, updated_at, updated_by_id FROM workspaces WHERE id = $1
		UNION ALL SELECT id, deleted_at, updated_at, updated_by_id FROM workspace_members WHERE workspace_id = $1
		UNION ALL SELECT id, deleted_at, updated_at, updated_by_id FROM workspace_user_properties WHERE workspace_id = $1
		UNION ALL SELECT id, deleted_at, updated_at, updated_by_id FROM workspace_member_invites WHERE workspace_id = $1`, acme.ID)
	if len(rows) != 5 {
		t.Errorf("acme's rows: %d, want 5: the workspace, alice's membership and settings, the two invitations", len(rows))
	}
	for id, d := range rows {
		if !d.deletedAtBy(later, alice) {
			t.Errorf("acme's row %s: %+v, want deleted at %v by alice", id, d, later)
		}
	}
}

// failingSettings is the store with its last deletion step failing.
type failingSettings struct {
	*postgresadapter.Store
}

var errDiskFull = errors.New("disk full")

func (failingSettings) DeleteWorkspacePreferences(context.Context, uuid.UUID, uuid.UUID, time.Time) error {
	return errDiskFull
}

// noProjects is the project module's cascade over a workspace without
// projects: its lock finds none, and the deletion's last step comes after
// the failure; a deletion demotes no one.
type noProjects struct{}

func (noProjects) LockWorkspaceProjects(context.Context, uuid.UUID) ([]uuid.UUID, error) {
	return nil, nil
}

func (noProjects) DeleteWorkspaceProjects(context.Context, uuid.UUID, uuid.UUID, time.Time) error {
	return errors.New("the projects' step ran after the failed one")
}

func (noProjects) DemoteToGuest(context.Context, uuid.UUID, uuid.UUID, uuid.UUID, time.Time) error {
	return errors.New("a deletion demoted a member")
}

func (noProjects) EndMemberships(context.Context, []uuid.UUID, uuid.UUID, uuid.UUID, time.Time) error {
	return errors.New("a deletion ended a member's project memberships")
}

// allowAll allows every action, as the workspace's admin.
type allowAll struct{}

func (allowAll) Authorize(context.Context, shared.Actor, shared.Action, shared.Target) (shared.Grant, error) {
	return shared.Grant{WorkspaceRole: shared.RoleAdmin}, nil
}

// The use case's cascade is one transaction on the database: when its
// last step of the workspace's own fails, the workspace, its invitations
// and its members are not deleted either.
func TestAFailedDeletionLeavesTheWorkspace(t *testing.T) {
	s, pool := newStore(t)
	alice, bob := newAccount(t, pool, "alice@corp.com"), newAccount(t, pool, "bob@corp.com")
	acme := newWorkspace(t, s, "Acme", "acme", alice)
	join(t, s, acme.ID, bob, shared.RoleMember)
	invite(t, s, acme.ID, "carol@corp.com", shared.RoleGuest, alice)
	uc := app.NewDeleteWorkspace(app.DeleteWorkspaceDeps{Workspaces: failingSettings{s}, Projects: noProjects{}, Auth: allowAll{}, Tx: postgres.NewTxManager(pool, 2*time.Second), Clock: clocktest.At(now), Events: &workspaceEvents{}, Logger: slog.New(slog.DiscardHandler)})

	err := uc.Execute(shared.WithActor(pgtest.Soon(t), shared.Actor{UserID: alice}), "acme")

	if !errors.Is(err, errDiskFull) {
		t.Fatalf("Execute() = %v, want %v", err, errDiskFull)
	}
	if w, err := s.WorkspaceBySlug(context.Background(), "acme"); err != nil || w.TotalMembers != 2 {
		t.Errorf("acme after the failure: %+v, %v; want it there with its 2 members", w, err)
	}
	if got := deletions(t, pool, "SELECT id, deleted_at, updated_at, updated_by_id FROM workspace_members WHERE deleted_at IS NOT NULL"); len(got) != 0 {
		t.Errorf("deleted memberships after the failure: %+v, want none", got)
	}
	if got := pendingEmails(t, pool, acme.ID); !slices.Equal(got, []string{"carol@corp.com"}) {
		t.Errorf("acme's invitations after the failure: %q, want carol's", got)
	}
}

type workspaceEvents struct{ received []shared.Event }

func (p *workspaceEvents) Publish(_ context.Context, e shared.Event) error {
	p.received = append(p.received, e)
	return nil
}
