package postgresadapter_test

import (
	"context"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/project/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/project/domain"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// A webhook render's project (M8 P2c spec 2.9, R7): its workspace, whether it is public and whether it is deleted,
// archived or not, deleted or not; and, deleted, whether the reader was its active member at its deletion, which the
// deletion's own statements leave so (DeleteProjects, DeleteProjectMembers at one moment): an active member's row,
// deleted with it, counts; a member ended before the deletion (EndMember) does not, nor one who never was, nor a
// row deleted at another moment, as a removal that deleted its row would leave it. An undeleted project has no
// membership at a deletion. Its access facts, which the Authorizer reads, find no deleted project. One not there,
// purged too, is not found.
func TestWebhookProjectRow(t *testing.T) {
	s, pool := newStore(t)
	ctx := context.Background()
	alice, bob, carol, dave := newAccount(t, pool, "render-alice@corp.com"), newAccount(t, pool, "render-bob@corp.com"),
		newAccount(t, pool, "render-carol@corp.com"), newAccount(t, pool, "render-dave@corp.com")
	acme := newWorkspace(t, pool, "render")
	public, private, shelved := newProject(t, s, acme, "Web", "WEB", alice), newProject(t, s, acme, "Ops", "OPS", alice),
		newProject(t, s, acme, "Old", "OLD", alice)
	exec(t, pool, "UPDATE projects SET network = $2 WHERE id = $1", private, int(domain.NetworkPrivate))
	exec(t, pool, "UPDATE projects SET archived_at = $2 WHERE id = $1", shelved, now)
	for _, m := range []uuid.UUID{alice, bob, carol} {
		if err := s.CreateMember(ctx, app.MemberRow{ID: uuid.NewV7(), WorkspaceID: acme, ProjectID: private, MemberID: m, Role: shared.RoleMember,
			CreatedBy: alice, Now: now}); err != nil {
			t.Fatal(err)
		}
	}
	read := func(name string, id, reader uuid.UUID, want app.WebhookRow, wantFound bool) {
		t.Helper()
		if got, found, err := s.WebhookProjectRow(ctx, id, reader); err != nil || found != wantFound || got != want {
			t.Errorf("%s: row = %+v, %t, %v; want %+v, %t", name, got, found, err, want, wantFound)
		}
	}
	read("public", public, alice, app.WebhookRow{WorkspaceID: acme, Public: true}, true)
	read("archived", shelved, alice, app.WebhookRow{WorkspaceID: acme, Public: true}, true)
	read("private, its active member, undeleted", private, alice, app.WebhookRow{WorkspaceID: acme}, true)
	read("not there", uuid.NewV7(), alice, app.WebhookRow{}, false)

	if err := s.EndMember(ctx, private, bob, alice, now); err != nil {
		t.Fatal(err)
	}
	earlier := now.Add(-time.Minute)
	exec(t, pool, "UPDATE project_members SET deleted_at = $3 WHERE project_id = $1 AND member_id = $2", private, carol, earlier)
	deletion := app.Deletion{WorkspaceID: acme, ProjectID: &private, By: alice, Now: now}
	if err := s.DeleteProjects(ctx, deletion); err != nil {
		t.Fatal(err)
	}
	if err := s.DeleteProjectMembers(ctx, deletion); err != nil {
		t.Fatal(err)
	}
	deleted := app.WebhookRow{WorkspaceID: acme, Deleted: true}
	read("deleted, its active member at the deletion", private, alice, app.WebhookRow{WorkspaceID: acme, Deleted: true, MemberAtDeletion: true}, true)
	read("deleted, a member ended before the deletion", private, bob, deleted, true)
	read("deleted, a row deleted at another moment", private, carol, deleted, true)
	read("deleted, never a member", private, dave, deleted, true)
	if _, found, err := s.ProjectFacts(ctx, private, alice); err != nil || found {
		t.Errorf("ProjectFacts of the deleted project = %t, %v; want none, which the Authorizer answers as not visible", found, err)
	}
}

// The project is read in the transaction ctx carries (M8 P2c spec R6, re-106 m6): in a read-only snapshot, a
// project deleted by another transaction since is read as the snapshot has it, undeleted.
func TestWebhookProjectRowReadsInTheTransactionCtxCarries(t *testing.T) {
	s, pool := newStore(t)
	alice := newAccount(t, pool, "render-snapshot@corp.com")
	web := newProject(t, s, newWorkspace(t, pool, "render-snapshot"), "Web", "WEB", alice)
	snapshot := postgres.NewTxManager(pool, 5*time.Second, postgres.ReadOnlySnapshot())
	err := snapshot.WithinTx(context.Background(), func(ctx context.Context) error {
		undeleted := func(when string) {
			t.Helper()
			if r, found, err := s.WebhookProjectRow(ctx, web, alice); err != nil || !found || r.Deleted {
				t.Errorf("%s: project %+v, %t, %v; want undeleted, as the snapshot has it", when, r, found, err)
			}
		}
		undeleted("first read")
		exec(t, pool, "UPDATE projects SET deleted_at = $2 WHERE id = $1", web, now)
		undeleted("after another transaction deleted it")
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	if r, _, err := s.WebhookProjectRow(context.Background(), web, alice); err != nil || !r.Deleted {
		t.Fatalf("after the snapshot: %+v, %v; want deleted", r, err)
	}
}
