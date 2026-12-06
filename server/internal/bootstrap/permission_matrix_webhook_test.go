package bootstrap

import (
	"encoding/json"
	"log/slog"
	"net/http"
	"regexp"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/identity"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
)

// The rows of the permission matrix of the webhooks (M8 P2b spec §2.10,
// R10), on the workspace level's columns alone: webhook.read and
// webhook.write let a workspace's admins in and no one else (M8 design
// 3.10), so its member and guest are forbidden; the callers the workspace
// is not visible to are workspace.not_found under a slug, and
// webhook.not_found for a webhook named by its id: never's and the removed
// member's of acme's, the deleted workspace's admin's of gone's. Every
// row writes, each cell on a copy of its own that its prepare gives the
// four webhooks the rows name (seedMatrixWebhooks), prepareMatrix left as
// it is (M7 P3d's precedent): one of each of acme's two admins, the
// admin's own and the other admin's, the member who is a project's member
// and a workspace admin; gone's admin's, deleted with gone; and other's
// admin's, never's, which acme's list must not show. A change and a new
// secret take a webhook over from its owner, so each has a row on the
// admin's own and one on the other admin's (M8 design 3.6).

var (
	cellWebhookNotFound = cell{http.StatusNotFound, "webhook.not_found"}
	cellURLTaken        = cell{http.StatusConflict, "webhook.url_taken"}
)

// matrixWebhooks are the webhooks seedMatrixWebhooks writes, by their
// workspace's slug and their owner, each an admin of it.
var matrixWebhooks = []struct {
	slug  string
	owner caller
}{{"acme", callerAdmin}, {"acme", callerMemberAndAdmin}, {"gone", callerDeleted}, {"other", callerNever}}

// matrixWebhookIDs names, for newSeeded, the id of each of matrixWebhooks,
// by its workspace's slug, "/" and its owner, as a favorite's is.
func matrixWebhookIDs() map[string]uuid.UUID {
	ids := map[string]uuid.UUID{}
	for _, w := range matrixWebhooks {
		ids[w.slug+"/"+string(w.owner)] = uuid.NewV7()
	}
	return ids
}

// webhook is the id of owner's webhook in slug; one never seeded fails the
// test at once.
func (s seeded) webhook(slug string, owner caller) uuid.UUID {
	id, ok := s.webhooks[slug+"/"+string(owner)]
	if !ok {
		s.t.Helper()
		s.t.Fatalf("no webhook of %s in %s is seeded", owner, slug)
	}
	return id
}

// matrixWebhookURL is the URL seedMatrixWebhooks gives owner's webhook in
// slug, as the module stores it: a loopback address the test profile's
// webhook.allow_cidrs allows (testConfig).
func matrixWebhookURL(slug string, owner caller) string {
	return "http://127.0.0.1:9/" + slug + "/" + strings.ReplaceAll(string(owner), " ", "-")
}

// matrixWebhookSecret is the secret seedMatrixWebhooks seals for each.
const matrixWebhookSecret = "nrv_whs_AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8"

// seedMatrixWebhooks is the rows' prepare: each of matrixWebhooks written
// directly on the cell's copy at url, over a pool it closes before the
// cell's app starts. Each is its owner's, created and last changed by him,
// taking the events of work items, on; its secret sealed as the module
// seals one, with its id as the additional data, under the matrix's signing
// key (testKeyPEM) and its key id, so that its secret is available to the
// cell's app. gone's is deleted at gone's deletion by its admin, as the
// deletion's subscriber leaves it; each created when its workspace was,
// and last changed then, or when it was deleted.
func seedMatrixWebhooks(t *testing.T, _ caller, s seeded, url string) {
	t.Helper()
	keys, err := identity.LoadKeys([]byte(testKeyPEM), slog.New(slog.DiscardHandler))
	if err != nil {
		t.Fatal(err)
	}
	sealer, err := keys.Sealer("webhook-secret")
	if err != nil {
		t.Fatal(err)
	}
	keyID := sealer.KeyID()
	pool := openPool(t, url)
	defer pool.Close()
	for _, w := range matrixWebhooks {
		id, owner, workspace := s.webhook(w.slug, w.owner), s.account(w.owner), s.workspace(w.slug)
		var createdAt time.Time
		var deletedAt *time.Time
		if err := pool.QueryRow(pgtest.Soon(t), "SELECT created_at, deleted_at FROM workspaces WHERE id = $1", workspace).Scan(&createdAt,
			&deletedAt); err != nil {
			t.Fatalf("reading %s: %v", w.slug, err)
		}
		updatedAt := createdAt
		if deletedAt != nil {
			updatedAt = *deletedAt
		}
		tag, err := pool.Exec(pgtest.Soon(t), `INSERT INTO webhooks (id, workspace_id, url, secret_ciphertext, secret_key_id, owner_id, issue,
				created_by_id, updated_by_id, created_at, updated_at, deleted_at)
			VALUES ($1, $2, $3, $4, $5, $6, true, $6, $6, $7, $8, $9)`, id, workspace, matrixWebhookURL(w.slug, w.owner),
			sealer.Seal([]byte(matrixWebhookSecret), id[:]), keyID[:], owner, createdAt, updatedAt, deletedAt)
		if err != nil || tag.RowsAffected() != 1 {
			t.Fatalf("seeding %s's webhook in %s: %d rows, %v; want 1", w.owner, w.slug, tag.RowsAffected(), err)
		}
	}
}

// webhookAnswer is what a check reads of a webhook answered.
type webhookAnswer struct {
	ID              uuid.UUID `json:"id"`
	WorkspaceID     uuid.UUID `json:"workspace_id"`
	URL             string    `json:"url"`
	OwnerID         uuid.UUID `json:"owner_id"`
	Project         bool      `json:"project"`
	Issue           bool      `json:"issue"`
	IsActive        bool      `json:"is_active"`
	SecretAvailable bool      `json:"secret_available"`
}

// secretPattern is a webhook's secret: nrv_whs_ and 43 characters of
// unpadded base64url (M8 design 3.4).
var secretPattern = regexp.MustCompile(`^nrv_whs_[A-Za-z0-9_-]{43}$`)

// webhookOf decodes answer, a webhook, and its secret, "" when it has
// none.
func webhookOf(t *testing.T, answer string) (webhookAnswer, string) {
	t.Helper()
	var w webhookAnswer
	decodeAnswer(t, answer, &w)
	var fields map[string]json.RawMessage
	decodeAnswer(t, answer, &fields)
	secret, ok := fields["secret"]
	if !ok {
		return w, ""
	}
	var s string
	decodeAnswer(t, string(secret), &s)
	if !secretPattern.MatchString(s) {
		t.Errorf("the secret %q is not nrv_whs_ and 43 characters of base64url", s)
	}
	return w, s
}

// answersTheWebhook is a check: the answer is whose webhook of the
// column's workspace, owned now by owner, its secret available, with
// a secret when withSecret and without one otherwise.
func answersTheWebhook(whose, owner func(caller) caller, withSecret bool) func(*testing.T, caller, seeded, string) {
	return func(t *testing.T, c caller, s seeded, answer string) {
		w, secret := webhookOf(t, answer)
		id := s.webhook(workspaceOf(c), whose(c))
		if w.ID != id || w.WorkspaceID != s.workspace(workspaceOf(c)) || w.OwnerID != s.account(owner(c)) || !w.SecretAvailable {
			t.Errorf("%s's answer %s; want %s's webhook %s, owned by %s, its secret available", c, answer, whose(c), id, owner(c))
		}
		if (secret != "") != withSecret {
			t.Errorf("%s's answer %s; want a secret %t", c, answer, withSecret)
		}
	}
}

// listsAcmesWebhooks: the admin's list is acme's two webhooks alone, the
// newest first, each owned by its admin, its secret available, without
// its secret; never's of other is not among them.
func listsAcmesWebhooks(t *testing.T, c caller, s seeded, answer string) {
	var list struct {
		Data []json.RawMessage `json:"data"`
	}
	decodeAnswer(t, answer, &list)
	if len(list.Data) != 2 {
		t.Fatalf("%s's webhooks in acme = %s; want acme's two", c, answer)
	}
	// Created at one moment, the two are listed by their ids, descending.
	first, second := callerAdmin, callerMemberAndAdmin
	if s.webhook("acme", first).Compare(s.webhook("acme", second)) < 0 {
		first, second = second, first
	}
	for i, owner := range []caller{first, second} {
		w, secret := webhookOf(t, string(list.Data[i]))
		if w.ID != s.webhook("acme", owner) || w.OwnerID != s.account(owner) || !w.SecretAvailable || secret != "" ||
			w.URL != matrixWebhookURL("acme", owner) {
			t.Errorf("%s's webhooks in acme = %s; want %s's %s at %d, its secret available and not answered", c, answer, owner,
				s.webhook("acme", owner), i)
		}
	}
}

// createdByTheCaller: the new webhook is the caller's, of his workspace,
// at its URL normalized, on and taking no kind, with its secret, available.
func createdByTheCaller(t *testing.T, c caller, s seeded, answer string) {
	w, secret := webhookOf(t, answer)
	if w.WorkspaceID != s.workspace(workspaceOf(c)) || w.OwnerID != s.account(c) || w.URL != matrixWebhookURL("new", c) ||
		!w.IsActive || w.Project || w.Issue || !w.SecretAvailable || secret == "" {
		t.Errorf("%s's new webhook = %s; want his, at %s, on, no kind, with its secret, available", c, answer, matrixWebhookURL("new", c))
	}
}

// toWebhook is the request of a row whose callers each send method, with
// body, to whose webhook of their column's workspace.
func toWebhook(method, path, body string, whose func(caller) caller) func(caller, seeded) (string, string, string) {
	return func(c caller, s seeded) (string, string, string) {
		return method, "/api/v0/webhooks/" + s.webhook(workspaceOf(c), whose(c)).String() + path, body
	}
}

// ownWebhook names, for each column, its workspace's admin's webhook:
// acme's admin's own, or gone's admin's.
func ownWebhook(c caller) caller { return matrixAdmins[workspaceOf(c)] }

// anotherAdminsWebhook names, for each column of acme, the webhook of
// acme's other admin, whom acme's admin's change takes it over from; gone
// has one admin and one webhook, his.
func anotherAdminsWebhook(c caller) caller {
	if workspaceOf(c) == "acme" {
		return callerMemberAndAdmin
	}
	return ownWebhook(c)
}

// ofTheWorkspace are the cells of a row under a workspace's slug: the
// admin's answer, forbidden for its member and guest, and
// workspace.not_found for the callers it is not visible to.
func ofTheWorkspace(admin cell) map[caller]cell {
	return inWorkspace(admin, cellForbidden, cellForbidden)
}

// ofAWebhook are the cells of a row on a webhook named by its id: the
// admin's answer, forbidden for its workspace's member and guest, and
// webhook.not_found for the callers its workspace is not visible to.
func ofAWebhook(admin cell) map[caller]cell {
	return workspaceCells(admin, cellForbidden, cellForbidden, cellWebhookNotFound, cellWebhookNotFound, cellWebhookNotFound)
}

func webhookMatrixRows() []matrixRow {
	created := func(c caller, _ seeded) (string, string, string) {
		return http.MethodPost, "/api/v0/workspaces/" + workspaceOf(c) + "/webhooks",
			`{"url":"` + strings.Replace(matrixWebhookURL("new", c), "http:", "HTTP:", 1) + `"}`
	}
	// The admin's own webhook's URL, spelled otherwise: the same once
	// normalized (M8 P2b spec R4, R11).
	taken := `{"url":"` + strings.Replace(matrixWebhookURL("acme", callerAdmin), "http://127.0.0.1:9/", "HTTP://127.0.0.1:09/", 1) + `"}`
	itself := func(c caller) caller { return c }
	return []matrixRow{
		{op: "listWebhooks", write: true, prepare: seedMatrixWebhooks, request: toWorkspace(http.MethodGet, "/webhooks", ""),
			cells: ofTheWorkspace(cellOK), check: listsAcmesWebhooks},
		{op: "createWebhook", variant: "a new URL", write: true, prepare: seedMatrixWebhooks, request: created,
			cells: ofTheWorkspace(cellCreated), check: createdByTheCaller},
		{op: "createWebhook", variant: "a URL acme's admin's webhook has", write: true, prepare: seedMatrixWebhooks,
			request: toWorkspace(http.MethodPost, "/webhooks", taken), cells: ofTheWorkspace(cellURLTaken)},
		{op: "getWebhook", write: true, prepare: seedMatrixWebhooks, request: toWebhook(http.MethodGet, "", "", ownWebhook),
			cells: ofAWebhook(cellOK), check: answersTheWebhook(ownWebhook, ownWebhook, false)},
		{op: "deleteWebhook", write: true, prepare: seedMatrixWebhooks, request: toWebhook(http.MethodDelete, "", "", ownWebhook),
			cells: ofAWebhook(cellNoContent)},
		{op: "updateWebhook", variant: "his own", write: true, prepare: seedMatrixWebhooks,
			request: toWebhook(http.MethodPatch, "", `{"project":true}`, ownWebhook), cells: ofAWebhook(cellOK),
			check: answersTheWebhook(ownWebhook, itself, false)},
		{op: "updateWebhook", variant: "another admin's, taken over", write: true, prepare: seedMatrixWebhooks,
			request: toWebhook(http.MethodPatch, "", `{"project":true}`, anotherAdminsWebhook), cells: ofAWebhook(cellOK),
			check: answersTheWebhook(anotherAdminsWebhook, itself, false)},
		{op: "regenerateWebhookSecret", variant: "his own", write: true, prepare: seedMatrixWebhooks,
			request: toWebhook(http.MethodPost, "/regenerate-secret", "", ownWebhook), cells: ofAWebhook(cellOK),
			check: answersTheWebhook(ownWebhook, itself, true)},
		{op: "regenerateWebhookSecret", variant: "another admin's, taken over", write: true, prepare: seedMatrixWebhooks,
			request: toWebhook(http.MethodPost, "/regenerate-secret", "", anotherAdminsWebhook), cells: ofAWebhook(cellOK),
			check: answersTheWebhook(anotherAdminsWebhook, itself, true)},
	}
}
