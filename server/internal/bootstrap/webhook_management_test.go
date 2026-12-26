package bootstrap

import (
	"bytes"
	"encoding/json"
	"log/slog"
	"net/http"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/open-nerve/NerveProject/server/internal/modules/identity"
	"github.com/open-nerve/NerveProject/server/internal/modules/webhook"
	"github.com/open-nerve/NerveProject/server/internal/platform/config"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver/apitest"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
	"github.com/open-nerve/NerveProject/server/migrations"
)

// hookAnswer is a webhook as the API answers it; Secret is nil when the
// answer has no secret.
type hookAnswer struct {
	ID                  uuid.UUID  `json:"id"`
	WorkspaceID         uuid.UUID  `json:"workspace_id"`
	URL                 string     `json:"url"`
	OwnerID             uuid.UUID  `json:"owner_id"`
	Project             bool       `json:"project"`
	Issue               bool       `json:"issue"`
	Cycle               bool       `json:"cycle"`
	Module              bool       `json:"module"`
	IssueComment        bool       `json:"issue_comment"`
	IsActive            bool       `json:"is_active"`
	DisabledReason      *string    `json:"disabled_reason"`
	ConsecutiveFailures int        `json:"consecutive_failures"`
	FailingSince        *time.Time `json:"failing_since"`
	SecretAvailable     bool       `json:"secret_available"`
	Secret              *string    `json:"secret"`
}

func hooksOf(slug string) string                        { return "/api/v0/workspaces/" + slug + "/webhooks" }
func hookPath(id uuid.UUID) string                      { return "/api/v0/webhooks/" + id.String() }
func hookRegeneration(id uuid.UUID) string              { return hookPath(id) + "/regenerate-secret" }
func hookOf(t *testing.T, answer string) (h hookAnswer) { decodeAnswer(t, answer, &h); return h }

// hookBody is the JSON body {"url": url}.
func hookBody(url string) string {
	b, _ := json.Marshal(map[string]string{"url": url})
	return string(b)
}

// newHook is the webhook the account name creates in the workspace slug
// with body: 201, his, its secret available and answered this once, of the
// format (secretPattern).
func (w issueWorld) newHook(t *testing.T, name, slug, body string) hookAnswer {
	t.Helper()
	h := hookOf(t, w.send(t, name, http.MethodPost, hooksOf(slug), body, http.StatusCreated))
	if h.Secret == nil || !secretPattern.MatchString(*h.Secret) || !h.SecretAvailable || h.OwnerID != w.ids[name] {
		t.Fatalf("%s's new webhook %+v; want his, its secret nrv_whs_ and 43 characters of base64url, available", name, h)
	}
	return h
}

// listedHooks are the webhooks of the workspace slug the account name lists.
func (w issueWorld) listedHooks(t *testing.T, name, slug string) []hookAnswer {
	t.Helper()
	var list struct {
		Data []hookAnswer `json:"data"`
	}
	decodeAnswer(t, w.send(t, name, http.MethodGet, hooksOf(slug), "", http.StatusOK), &list)
	return list.Data
}

// hookRow is a webhook's row as the database holds it, and as text.
type hookRow struct {
	URL           string
	OwnerID       uuid.UUID
	Sealed, KeyID []byte
	Active        bool
	Reason        *string
	Failures      int
	FailingSince  *time.Time
	UpdatedAt     time.Time
	UpdatedBy     *uuid.UUID
	DeletedAt     *time.Time
	Text          string
}

func storedHook(t *testing.T, pool *pgxpool.Pool, id uuid.UUID) hookRow {
	t.Helper()
	var r hookRow
	if err := pool.QueryRow(pgtest.Soon(t), `SELECT url, owner_id, secret_ciphertext, secret_key_id, is_active, disabled_reason,
			consecutive_failures, failing_since, updated_at, updated_by_id, deleted_at, h::text FROM webhooks h WHERE id = $1`, id).Scan(&r.URL,
		&r.OwnerID, &r.Sealed, &r.KeyID, &r.Active, &r.Reason, &r.Failures, &r.FailingSince, &r.UpdatedAt, &r.UpdatedBy, &r.DeletedAt, &r.Text); err != nil {
		t.Fatalf("reading the webhook %s: %v", id, err)
	}
	return r
}

// hooksIn counts the rows of webhooks, deleted or not, under workspace.
func hooksIn(t *testing.T, pool *pgxpool.Pool, workspace uuid.UUID) int {
	t.Helper()
	var n int
	if err := pool.QueryRow(pgtest.Soon(t), "SELECT count(*) FROM webhooks WHERE workspace_id = $1", workspace).Scan(&n); err != nil {
		t.Fatal(err)
	}
	return n
}

// hookSealer is the sealer of the webhooks' secrets that identity derives
// from the signing key keyPEM, the app's when it signs with keyPEM.
func hookSealer(t *testing.T, keyPEM string) identity.Sealer {
	t.Helper()
	keys, err := identity.LoadKeys([]byte(keyPEM), slog.New(slog.DiscardHandler))
	if err != nil {
		t.Fatal(err)
	}
	sealer, err := keys.Sealer(webhook.SecretSealerPurpose)
	if err != nil {
		t.Fatal(err)
	}
	return sealer
}

// openedAs is sealed opened by sealer with id as the additional data, ""
// when it does not open.
func openedAs(sealer identity.Sealer, sealed []byte, id uuid.UUID) string {
	plain, err := sealer.Open(sealed, id[:])
	if err != nil {
		return ""
	}
	return string(plain)
}

// keyedIssueWorld is newIssueWorldWith signing with testKeyPEM, so that a
// test opens what the app sealed (hookSealer).
func keyedIssueWorld(t *testing.T, configure func(*config.Config)) issueWorld {
	t.Helper()
	key := writeFile(t, testKeyPEM)
	return newIssueWorldWith(t, func(c *config.Config) { c.Auth.JWT.PrivateKeyFile = key; configure(c) })
}

// K1 (M8 design 2, 3.4; M8 P2b spec §2.11, R15, re-105 I4, m7), through
// the wired app and its database, alice's acme, the app signing with
// testKeyPEM and logging every level: alice creates a webhook with her
// session and one with a personal access token, each hers, its secret
// answered once, of the format and available. Its row holds the URL
// normalized and the secret only sealed: neither the sealed bytes nor the
// row's text hold it, the key id is the sealer's of testKeyPEM, and it
// opens with the row's id, as the secret answered, and not with the other
// row's. The list and the read answer no secret. Each change of a field,
// the URL among them, turning it off and on, which clears the failures and
// the reason it was off, answers no secret either and leaves the sealed
// secret and its key id byte for byte as they were, still opening as the
// secret answered at the creation. A deletion is read as gone; a new
// secret is another, sealed in its place, the owner alice still; one off
// for its secret is on again by it, one off for its owner stays off. No
// secret answered, nor nrv_whs_, is in the app's log.
func TestAWebhooksSecretIsAnsweredOnceAndStoredOnlySealed(t *testing.T) {
	t.Parallel()
	var logs lockedBuffer
	url := pgtest.NewDatabase(t)
	cfg := testConfig(t, url, false)
	cfg.Auth.JWT.PrivateKeyFile = writeFile(t, testKeyPEM)
	base := startAppLogging(t, cfg, migrations.FS(), slog.New(slog.NewTextHandler(&logs, &slog.HandlerOptions{Level: slog.LevelDebug})))
	w := prepareIssueWorld(t, issueWorld{contract: apitest.Load(t), base: base, pool: openPool(t, url), tokens: map[string]string{},
		ids: map[string]uuid.UUID{}})
	w.tokens["alice's token"], w.ids["alice's token"] = createPAT(t, w.contract, w.base, w.tokens["alice"]).Token, w.ids["alice"]
	sealer, alice := hookSealer(t, testKeyPEM), w.ids["alice"]
	keyID := sealer.KeyID()

	session := w.newHook(t, "alice", "acme", hookBody(" HTTP://127.0.0.1:009/session/%7Ea?b=2&a=1 "))
	pat := w.newHook(t, "alice's token", "acme", `{"url":"http://127.0.0.1:9/token","issue":true}`)
	answered := []string{*session.Secret, *pat.Secret}
	if session.URL != "http://127.0.0.1:9/session/%7Ea?b=2&a=1" || !session.IsActive || session.Issue || pat.URL != "http://127.0.0.1:9/token" ||
		!pat.Issue || *session.Secret == *pat.Secret {
		t.Fatalf("created %+v and %+v; want the URLs normalized, the defaults, two secrets", session, pat)
	}
	for _, h := range []struct{ made, other hookAnswer }{{session, pat}, {pat, session}} {
		row, secret := storedHook(t, w.pool, h.made.ID), *h.made.Secret
		switch {
		case row.URL != h.made.URL || row.OwnerID != alice:
			t.Errorf("%s's row has %s, owned by %s; want %s, alice's", h.made.ID, row.URL, row.OwnerID, h.made.URL)
		case bytes.Contains(row.Sealed, []byte(secret)) || strings.Contains(row.Text, secret):
			t.Errorf("%s's row holds its secret: %s", h.made.ID, row.Text)
		case !bytes.Equal(row.KeyID, keyID[:]):
			t.Errorf("%s's key id %x; want the sealer's %x", h.made.ID, row.KeyID, keyID)
		case openedAs(sealer, row.Sealed, h.made.ID) != secret:
			t.Errorf("%s's sealed secret does not open with its id as the secret answered", h.made.ID)
		case openedAs(sealer, row.Sealed, h.other.ID) != "":
			t.Errorf("%s's sealed secret opens with %s's id", h.made.ID, h.other.ID)
		}
	}
	listed := w.listedHooks(t, "alice", "acme")
	read := hookOf(t, w.send(t, "alice", http.MethodGet, hookPath(session.ID), "", http.StatusOK))
	if len(listed) != 2 || listed[0].ID != pat.ID || listed[1].ID != session.ID || read.ID != session.ID {
		t.Fatalf("listed %+v, read %+v; want the token's, then the session's", listed, read)
	}
	for _, h := range append(listed, read) {
		if h.Secret != nil || h.OwnerID != alice || !h.SecretAvailable {
			t.Errorf("read %+v; want no secret, alice its owner, its secret available", h)
		}
	}

	created := storedHook(t, w.pool, session.ID)
	for _, change := range []struct {
		name, body string
		answers    func(hookAnswer) bool
		before     string
	}{
		{"the URL", `{"url":"HTTP://127.0.0.1:0010/changed"}`, func(h hookAnswer) bool { return h.URL == "http://127.0.0.1:10/changed" }, ""},
		// A Unicode host is stored in IDNA's ASCII: full-width digits and
		// stops map to an IPv4 literal, which no resolver answers (spec R16).
		{"a Unicode host", hookBody("http://１２７．０．０．１:9/wide"), func(h hookAnswer) bool { return h.URL == "http://127.0.0.1:9/wide" }, ""},
		{"project", `{"project":true}`, func(h hookAnswer) bool { return h.Project }, ""},
		{"issue", `{"issue":true}`, func(h hookAnswer) bool { return h.Issue }, ""},
		{"cycle", `{"cycle":true}`, func(h hookAnswer) bool { return h.Cycle }, ""},
		{"module", `{"module":true}`, func(h hookAnswer) bool { return h.Module }, ""},
		{"issue_comment", `{"issue_comment":true}`, func(h hookAnswer) bool { return h.IssueComment }, ""},
		{"off", `{"is_active":false}`, func(h hookAnswer) bool { return !h.IsActive && h.DisabledReason == nil }, ""},
		{"on", `{"is_active":true}`, func(h hookAnswer) bool {
			return h.IsActive && h.DisabledReason == nil && h.ConsecutiveFailures == 0 && h.FailingSince == nil
		}, "UPDATE webhooks SET consecutive_failures = 3, failing_since = now(), disabled_reason = 'failures' WHERE id = $1"},
	} {
		t.Run("changing "+change.name, func(t *testing.T) {
			if change.before != "" {
				if _, err := w.pool.Exec(pgtest.Soon(t), change.before, session.ID); err != nil {
					t.Fatal(err)
				}
			}
			h := hookOf(t, w.send(t, "alice", http.MethodPatch, hookPath(session.ID), change.body, http.StatusOK))
			row := storedHook(t, w.pool, session.ID)
			if !change.answers(h) || h.Secret != nil || h.OwnerID != alice || row.URL != h.URL || row.Active != h.IsActive ||
				row.Failures != h.ConsecutiveFailures || (row.FailingSince == nil) != (h.FailingSince == nil) || (row.Reason == nil) != (h.DisabledReason == nil) {
				t.Errorf("answered %+v, stored %+v; want the change, no secret, alice its owner, the row as answered", h, row)
			}
			if !bytes.Equal(row.Sealed, created.Sealed) || !bytes.Equal(row.KeyID, created.KeyID) ||
				openedAs(sealer, row.Sealed, session.ID) != *session.Secret {
				t.Errorf("after the change the sealed secret %x, key id %x; want %x, %x, byte for byte, opening as the secret created",
					row.Sealed, row.KeyID, created.Sealed, created.KeyID)
			}
		})
	}

	w.send(t, "alice", http.MethodDelete, hookPath(pat.ID), "", http.StatusNoContent)
	if status, body := call(t, w.contract, http.MethodGet, w.base+hookPath(pat.ID), w.tokens["alice"], ""); status != http.StatusNotFound ||
		problemCode(t, []byte(body)) != "webhook.not_found" {
		t.Errorf("reading the deleted webhook = %d %s; want webhook.not_found", status, body)
	}
	if left := w.listedHooks(t, "alice", "acme"); len(left) != 1 || left[0].ID != session.ID {
		t.Errorf("listed %+v after the deletion; want the session's alone", left)
	}
	if row := storedHook(t, w.pool, pat.ID); row.DeletedAt == nil || row.UpdatedBy == nil || *row.UpdatedBy != alice || row.OwnerID != alice {
		t.Errorf("the deleted row %+v; want deleted, last by alice, owned by her", row)
	}

	again := hookOf(t, w.send(t, "alice", http.MethodPost, hookRegeneration(session.ID), "", http.StatusOK))
	if again.Secret == nil || !secretPattern.MatchString(*again.Secret) || *again.Secret == *session.Secret || again.OwnerID != alice ||
		!again.SecretAvailable {
		t.Fatalf("the new secret's answer %+v; want another secret, alice the owner still, available", again)
	}
	answered = append(answered, *again.Secret)
	if row := storedHook(t, w.pool, session.ID); openedAs(sealer, row.Sealed, session.ID) != *again.Secret || row.OwnerID != alice ||
		bytes.Contains(row.Sealed, []byte(*again.Secret)) {
		t.Errorf("after the new secret the row %+v; want it sealed, opening as the new secret", row)
	}
	for _, off := range []struct {
		reason string
		on     bool
	}{{"secret_unavailable", true}, {"owner_not_admin", false}} {
		if _, err := w.pool.Exec(pgtest.Soon(t), `UPDATE webhooks SET is_active = false, disabled_reason = $2, consecutive_failures = 2,
				failing_since = now() WHERE id = $1`, session.ID, off.reason); err != nil {
			t.Fatal(err)
		}
		h := hookOf(t, w.send(t, "alice", http.MethodPost, hookRegeneration(session.ID), "", http.StatusOK))
		if h.Secret == nil {
			t.Fatalf("a new secret of one off for %s answered none: %+v", off.reason, h)
		}
		answered = append(answered, *h.Secret)
		row := storedHook(t, w.pool, session.ID)
		cleared := h.IsActive && h.DisabledReason == nil && h.ConsecutiveFailures == 0 && h.FailingSince == nil && row.Active && row.Reason == nil &&
			row.Failures == 0 && row.FailingSince == nil
		kept := !h.IsActive && h.DisabledReason != nil && *h.DisabledReason == off.reason && h.FailingSince != nil && !row.Active && row.Reason != nil &&
			*row.Reason == off.reason && row.FailingSince != nil
		if (off.on && !cleared) || (!off.on && !kept) {
			t.Errorf("a new secret of one off for %s answered %+v, stored %+v; want it on again %t", off.reason, h, row, off.on)
		}
	}

	if status, body := call(t, w.contract, http.MethodPost, w.base+hooksOf("acme"), w.tokens["alice"], hookBody("http://10.0.0.1/refused")); status !=
		http.StatusUnprocessableEntity {
		t.Errorf("creating a refused webhook = %d %s; want 422", status, body)
	}
	logged := logs.String()
	if !strings.Contains(logged, "database pool created") {
		t.Fatalf("the log is not the app's: %s", logged)
	}
	for _, secret := range append(answered, "nrv_whs_") {
		if strings.Contains(logged, secret) {
			t.Errorf("the log holds %s", secret)
		}
	}
}

// A webhook's URL is compared, and its length counted, once normalized (M8
// design 3.5; M8 P2b spec §2.11, R4, R11, re-105 I3): in acme, another
// spelling of a URL a webhook has, created or changed to, is
// webhook.url_taken, and nothing is written; another path, the same URL in
// another workspace and, once its webhook is deleted, in acme are taken.
// A URL of 1024 bytes once normalized is taken, one of 1025 too long; a
// URL of white space alone is required; the longest inputs of many bytes,
// 1024 three-byte characters in the path, or a host its punycode makes too
// long, are refused (422), never a failure of the database, and write
// nothing. IP literals alone (spec R16).
func TestAWebhooksURLIsComparedAndCountedOnceNormalized(t *testing.T) {
	t.Parallel()
	w := newIssueWorld(t)
	w.send(t, "alice", http.MethodPost, "/api/v0/workspaces", `{"name":"Other","slug":"other"}`, http.StatusCreated)
	first := w.newHook(t, "alice", "acme", `{"url":"http://127.0.0.1/dup"}`)
	second := w.newHook(t, "alice", "acme", `{"url":"http://127.0.0.1/dup/2"}`)
	before := hooksIn(t, w.pool, w.acme)
	refuses := func(t *testing.T, method, path, body, want string) {
		t.Helper()
		status, answer := call(t, w.contract, method, w.base+path, w.tokens["alice"], body)
		if got := refusalOf(t, []byte(answer), false); status >= 500 || got != want {
			t.Errorf("%s %s %.80s = %d %s; want %s", method, path, body, status, answer, want)
		}
	}
	refuses(t, http.MethodPost, hooksOf("acme"), `{"url":"HTTP://127.0.0.1:80/dup"}`, "webhook.url_taken")
	refuses(t, http.MethodPatch, hookPath(second.ID), `{"url":"http://127.0.0.1:080/dup"}`, "webhook.url_taken")
	if n, row := hooksIn(t, w.pool, w.acme), storedHook(t, w.pool, second.ID); n != before || row.URL != second.URL {
		t.Errorf("after the refusals acme has %d rows, the second's URL %s; want %d, %s", n, row.URL, before, second.URL)
	}
	w.newHook(t, "alice", "other", `{"url":"http://127.0.0.1/dup"}`)
	w.send(t, "alice", http.MethodDelete, hookPath(first.ID), "", http.StatusNoContent)
	w.newHook(t, "alice", "acme", `{"url":"HTTP://127.0.0.1:80/dup"}`)

	path := strings.Repeat("a", 1024-len("http://127.0.0.1/"))
	exactly := "http://127.0.0.1/" + path
	if h := w.newHook(t, "alice", "acme", hookBody("HTTP://127.0.0.1:80/"+path)); h.URL != exactly {
		t.Errorf("the URL of 1024 bytes once normalized is stored as %s", h.URL)
	}
	// 84 labels "ü": 251 bytes as given, 671 in punycode (xn--tda).
	labels := strings.TrimSuffix(strings.Repeat("ü.", 84), ".")
	before = hooksIn(t, w.pool, w.acme)
	for _, tt := range []struct{ name, url, want string }{
		{"white space alone", "  ", "validation_failed url required"},
		{"1025 bytes once normalized", exactly + "a", "validation_failed url too_long"},
		{"1024 three-byte characters in the path", "http://127.0.0.1/" + strings.Repeat("€", 1024), "webhook.url_not_allowed"},
		{"a host its punycode makes too long", "http://" + labels + "/", "webhook.url_not_allowed"},
	} {
		refuses(t, http.MethodPost, hooksOf("acme"), hookBody(tt.url), tt.want)
		refuses(t, http.MethodPatch, hookPath(second.ID), hookBody(tt.url), tt.want)
	}
	if n, row := hooksIn(t, w.pool, w.acme), storedHook(t, w.pool, second.ID); n != before || row.URL != second.URL {
		t.Errorf("after the refusals acme has %d rows, the second's URL %s; want %d, %s", n, row.URL, before, second.URL)
	}
}
