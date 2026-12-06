package bootstrap

import (
	"testing"
	"uuid"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
)

// seedWebhook writes, directly, an undeleted webhook of workspace (M8 P2b
// spec §2.7), owned, created and last changed by owner, to a URL of its
// own, its secret any 80 bytes, as long as the module seals one, under any
// 16-byte key id: the deletion and purge guards write the webhook module's
// rows as fixtures, whose deletion with the workspace stamps them (R12).
func seedWebhook(t *testing.T, pool *pgxpool.Pool, workspace, owner uuid.UUID) {
	t.Helper()
	id := uuid.NewV7()
	if tag, err := pool.Exec(pgtest.Soon(t), `INSERT INTO webhooks (id, workspace_id, url, secret_ciphertext, secret_key_id, owner_id, issue,
			created_by_id, updated_by_id, created_at, updated_at)
		VALUES ($1, $2, $3, decode(repeat('01', 80), 'hex'), decode(repeat('ab', 16), 'hex'), $4, true, $4, $4, now(), now())`,
		id, workspace, "http://127.0.0.1:9/"+id.String(), owner); err != nil || tag.RowsAffected() != 1 {
		t.Fatalf("seeding a webhook of %s: %d rows, %v; want 1", workspace, tag.RowsAffected(), err)
	}
}
