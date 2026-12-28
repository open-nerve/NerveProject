package postgresadapter_test

import (
	"context"
	"errors"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/project/app"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// ProjectFacts reads the undeleted project, archived or not, whether it
// shows its guests every work item, and the user's membership of it while
// it is active: a membership ended or deleted is none, and so is an active
// membership of another project; a project deleted is not found. Each case
// is one fact changed from a project where the user is its member. Web
// shows its guests every work item, the others do not.
func TestProjectFacts(t *testing.T) {
	s, pool := newStore(t)
	ctx := context.Background()
	alice, bob := newAccount(t, pool, "alice@corp.com"), newAccount(t, pool, "bob@corp.com")
	carol := newAccount(t, pool, "carol@corp.com")
	acme := newWorkspace(t, pool, "acme")
	public := newProject(t, s, acme, "Web", "WEB", alice)
	exec(t, pool, "UPDATE projects SET guest_view_all_features = true WHERE id = $1", public)
	private := newProject(t, s, acme, "Secret", "SEC", alice)
	exec(t, pool, "UPDATE projects SET network = 0 WHERE id = $1", private)
	archived := newProject(t, s, acme, "Old", "OLD", alice)
	exec(t, pool, "UPDATE projects SET archived_at = now() WHERE id = $1", archived)
	deleted := newProject(t, s, acme, "Gone", "GONE", alice)
	exec(t, pool, "UPDATE projects SET deleted_at = now() WHERE id = $1", deleted)
	for _, m := range []struct {
		project, user uuid.UUID
		role          shared.Role
	}{{public, alice, shared.RoleGuest}, {private, alice, shared.RoleAdmin}, {archived, alice, shared.RoleMember},
		{deleted, alice, shared.RoleAdmin}, {public, bob, shared.RoleAdmin}, {private, bob, shared.RoleMember},
		{public, carol, shared.RoleAdmin}} {
		if err := s.CreateMember(ctx, app.MemberRow{ID: uuid.NewV7(), WorkspaceID: acme, ProjectID: m.project, MemberID: m.user, Role: m.role,
			CreatedBy: alice, Now: now}); err != nil {
			t.Fatal(err)
		}
	}
	exec(t, pool, "UPDATE project_members SET is_active = false WHERE project_id = $1 AND member_id = $2", public, bob)
	exec(t, pool, "UPDATE project_members SET deleted_at = now() WHERE project_id = $1 AND member_id = $2", private, bob)

	tests := []struct {
		name          string
		project, user uuid.UUID
		want          app.AccessFacts
		found         bool
	}{
		{"a public project's guest", public, alice, app.AccessFacts{WorkspaceID: acme, Public: true, Member: true, Role: shared.RoleGuest,
			GuestViewAll: true}, true},
		{"a private project's admin", private, alice, app.AccessFacts{WorkspaceID: acme, Member: true, Role: shared.RoleAdmin}, true},
		{"an archived project's member", archived, alice, app.AccessFacts{WorkspaceID: acme, Public: true, Member: true, Role: shared.RoleMember}, true},
		{"a membership ended", public, bob, app.AccessFacts{WorkspaceID: acme, Public: true, GuestViewAll: true}, true},
		{"a membership deleted", private, bob, app.AccessFacts{WorkspaceID: acme}, true},
		{"no membership", archived, bob, app.AccessFacts{WorkspaceID: acme, Public: true}, true},
		{"another project's membership", private, carol, app.AccessFacts{WorkspaceID: acme}, true},
		{"a project deleted", deleted, alice, app.AccessFacts{}, false},
		{"no project", uuid.NewV7(), alice, app.AccessFacts{}, false},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got, found, err := s.ProjectFacts(ctx, tt.project, tt.user)
			if err != nil || found != tt.found || got != tt.want {
				t.Errorf("ProjectFacts() = %+v, %v, %v; want %+v, %v", got, found, err, tt.want, tt.found)
			}
		})
	}
}

// ProjectFacts reads in the transaction ctx carries, as workspace's
// ActiveRole does: it sees the membership the transaction wrote before
// committing, and once that is rolled back, none.
func TestProjectFactsReadsInTheTransaction(t *testing.T) {
	s, pool := newStore(t)
	alice, bob := newAccount(t, pool, "alice@corp.com"), newAccount(t, pool, "bob@corp.com")
	acme := newWorkspace(t, pool, "acme")
	web := newProject(t, s, acme, "Web", "WEB", alice)
	var inside app.AccessFacts
	var found bool
	err := postgres.NewTxManager(pool, 2*time.Second).WithinTx(context.Background(), func(ctx context.Context) error {
		if err := s.CreateMember(ctx, app.MemberRow{ID: uuid.NewV7(), WorkspaceID: acme, ProjectID: web, MemberID: bob,
			Role: shared.RoleMember, CreatedBy: alice, Now: now}); err != nil {
			return err
		}
		var err error
		inside, found, err = s.ProjectFacts(ctx, web, bob)
		return errors.Join(err, errors.New("roll back"))
	})
	if want := (app.AccessFacts{WorkspaceID: acme, Public: true, Member: true, Role: shared.RoleMember}); err == nil || !found || inside != want {
		t.Errorf("in the transaction: %+v, %v, %v; want %+v, found", inside, found, err, want)
	}
	if f, found, err := s.ProjectFacts(context.Background(), web, bob); err != nil || !found || f.Member {
		t.Errorf("after the rollback: %+v, %v, %v; want bob no member", f, found, err)
	}
}
