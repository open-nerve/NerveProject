package bootstrap

import (
	"context"
	"fmt"
	"net/http"
	"testing"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/platform/config"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
)

// The takeover (M8 design 3.6; M8 P2b spec §2.11, R5, re-105 I4, m2),
// through the wired app, signing with testKeyPEM: of alice's webhooks in
// acme, wanda, acme's other admin, changes the URL of one, a kind of
// another, turns one off and one on, and gives one a new secret, and each
// is hers then, in the answer and in its row; each change leaves its
// sealed secret opening as the secret alice's creation answered, a new
// secret as the one it answered. wanda's deletion of one leaves it alice's.
// wanda's change of nothing, {} or each field as it is, the URL in another
// spelling of it, answers it alice's and writes nothing: its last change
// is alice's creation still. alice's own change leaves it hers. One off
// because its owner was no admin, which wanda changes a kind of, is hers
// then, and off still for that reason.
func TestAnotherAdminsChangeTakesAWebhookOver(t *testing.T) {
	t.Parallel()
	w := keyedIssueWorld(t, func(*config.Config) {})
	sealer, alice, wanda := hookSealer(t, testKeyPEM), w.ids["alice"], w.ids["wanda"]
	made := 0
	// Each is deleted once its subtest ends, so that acme never has more
	// than the test profile's webhook.max_per_workspace (M8 P2c spec R23).
	alices := func(t *testing.T, fields string) hookAnswer {
		t.Helper()
		made++
		h := w.newHook(t, "alice", "acme", fmt.Sprintf(`{"url":"http://127.0.0.1:9/alices/%d"%s}`, made, fields))
		t.Cleanup(func() {
			if _, err := w.pool.Exec(context.Background(), "UPDATE webhooks SET deleted_at = now() WHERE id = $1 AND deleted_at IS NULL", h.ID); err != nil {
				t.Error(err)
			}
		})
		return h
	}
	for _, tt := range []struct {
		name, fields, method string
		path                 func(uuid.UUID) string
		body                 string
	}{
		{"the URL", "", http.MethodPatch, hookPath, `{"url":"http://127.0.0.1:9/wandas"}`},
		{"a kind", "", http.MethodPatch, hookPath, `{"cycle":true}`},
		{"off", "", http.MethodPatch, hookPath, `{"is_active":false}`},
		{"on", `,"is_active":false`, http.MethodPatch, hookPath, `{"is_active":true}`},
		{"a new secret", "", http.MethodPost, hookRegeneration, ""},
	} {
		t.Run(tt.name, func(t *testing.T) {
			h := alices(t, tt.fields)
			answer := hookOf(t, w.send(t, "wanda", tt.method, tt.path(h.ID), tt.body, http.StatusOK))
			row, secret := storedHook(t, w.pool, h.ID), *h.Secret
			if answer.Secret != nil {
				secret = *answer.Secret
			}
			if answer.OwnerID != wanda || row.OwnerID != wanda {
				t.Errorf("wanda's change of alice's webhook answered %s its owner, stored %s; want wanda", answer.OwnerID, row.OwnerID)
			}
			if openedAs(sealer, row.Sealed, h.ID) != secret {
				t.Errorf("after wanda's change the sealed secret does not open as the secret answered last")
			}
		})
	}
	t.Run("deleting", func(t *testing.T) {
		h := alices(t, "")
		w.send(t, "wanda", http.MethodDelete, hookPath(h.ID), "", http.StatusNoContent)
		if row := storedHook(t, w.pool, h.ID); row.DeletedAt == nil || row.OwnerID != alice || row.UpdatedBy == nil || *row.UpdatedBy != wanda {
			t.Errorf("wanda's deletion of alice's webhook stored %+v; want it deleted by wanda, alice's", row)
		}
	})
	t.Run("changing nothing", func(t *testing.T) {
		h := alices(t, `,"issue":true`)
		created := storedHook(t, w.pool, h.ID)
		for _, body := range []string{`{}`, fmt.Sprintf(`{"url":"HTTP://127.0.0.1:009/alices/%d"}`, made), `{"project":false}`, `{"issue":true}`,
			`{"cycle":false}`, `{"module":false}`, `{"issue_comment":false}`, `{"is_active":true}`,
			fmt.Sprintf(`{"url":%q,"project":false,"issue":true,"cycle":false,"module":false,"issue_comment":false,"is_active":true}`, h.URL)} {
			answer := hookOf(t, w.send(t, "wanda", http.MethodPatch, hookPath(h.ID), body, http.StatusOK))
			row := storedHook(t, w.pool, h.ID)
			if answer.OwnerID != alice || row.OwnerID != alice || !row.UpdatedAt.Equal(created.UpdatedAt) || row.UpdatedBy == nil || *row.UpdatedBy != alice {
				t.Errorf("wanda's %s answered %s its owner, stored %+v; want alice's, last changed at its creation", body, answer.OwnerID, row)
			}
		}
	})
	t.Run("her own change", func(t *testing.T) {
		h := alices(t, "")
		answer := hookOf(t, w.send(t, "alice", http.MethodPatch, hookPath(h.ID), `{"module":true}`, http.StatusOK))
		if row := storedHook(t, w.pool, h.ID); answer.OwnerID != alice || row.OwnerID != alice || !answer.Module ||
			openedAs(sealer, row.Sealed, h.ID) != *h.Secret {
			t.Errorf("alice's change of her webhook answered %+v, stored %+v; want hers, its secret as created", answer, row)
		}
	})
	t.Run("off for its owner", func(t *testing.T) {
		h := alices(t, "")
		if _, err := w.pool.Exec(pgtest.Soon(t), "UPDATE webhooks SET is_active = false, disabled_reason = 'owner_not_admin' WHERE id = $1",
			h.ID); err != nil {
			t.Fatal(err)
		}
		answer := hookOf(t, w.send(t, "wanda", http.MethodPatch, hookPath(h.ID), `{"project":true}`, http.StatusOK))
		row := storedHook(t, w.pool, h.ID)
		if answer.OwnerID != wanda || row.OwnerID != wanda || answer.IsActive || row.Active || answer.DisabledReason == nil ||
			*answer.DisabledReason != "owner_not_admin" || row.Reason == nil || *row.Reason != "owner_not_admin" {
			t.Errorf("wanda's change of one off for its owner answered %+v, stored %+v; want hers, off for owner_not_admin still", answer, row)
		}
	})
}
