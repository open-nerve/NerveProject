package app_test

import (
	"context"
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"fmt"
	"reflect"
	"slices"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
	"github.com/open-nerve/NerveProject/server/internal/shared/sharedtest"
)

// The accounts, the workspace, the webhook and the moments of the use cases' tests: alice calls, an admin of acme;
// bob, another admin of it, created hook and owns it. Their names are how the calls are logged.
var (
	alice, bob = uuid.NewV7(), uuid.NewV7()
	acme, hook = uuid.NewV7(), uuid.NewV7()
	created    = time.Date(2026, 11, 2, 8, 0, 0, 0, time.UTC)
	moment     = time.Date(2026, 11, 20, 9, 30, 0, 123456000, time.UTC)
	// keyNow is the sealer's key id; keyOld, an earlier signing key's.
	keyNow, keyOld = [16]byte{'n', 'o', 'w'}, [16]byte{'o', 'l', 'd'}
	// bobsSealed is hook's sealed secret as stored.
	bobsSealed = []byte("bob's secret, sealed under keyNow")
)

// admin is a workspace admin's grant, which both rules of the webhooks allow.
var admin = shared.Grant{WorkspaceRole: shared.RoleAdmin}

// world is the fakes of the ports of the webhooks' use cases, one value for all of them but the transactions:
// Workspaces, Store, HostNames, Addresses, Sealer and the Authorizer. calls logs each call, in order, as sharedtest.Note
// does, and where each transaction begins and ends, so a test holds the whole order of a call's reads, decisions,
// checks, locks, clock, seals and writes.
type world struct {
	calls []string
	names map[uuid.UUID]string
	// slugs are the undeleted workspaces by slug as read without a lock; slugsLocked, when not nil, as read under the
	// lock; workspaceGone, the workspaces deleted while the lock waited.
	slugs, slugsLocked map[string]uuid.UUID
	workspaceGone      map[uuid.UUID]bool
	// rows are the webhooks as stored, deleted ones among them, each with its sealed secret. underLock are the
	// webhooks another write changed while LockWebhook waited, as it reads them; lockedGone, those it deleted.
	rows       map[uuid.UUID]*row
	underLock  map[uuid.UUID]domain.Webhook
	lockedGone map[uuid.UUID]bool
	// decide answers Authorize, told whether the call is in a transaction (under the locks, for a write).
	decide func(action shared.Action, inTx bool) (shared.Grant, error)
	// admit answers Admit; keyID is the Sealer's key id; writeErr, when not nil, answers every write.
	admit    func(url string) error
	keyID    [16]byte
	writeErr error
	// seals are Seal's calls; changes and secrets, what UpdateWebhook and RegenerateSecret were given; deletions,
	// DeleteWebhook's calls.
	seals     []seal
	changes   []app.Change
	secrets   []app.NewSecret
	deletions []deletion
}

// row is a webhook as stored: its columns, its sealed secret, and whether it is deleted.
type row struct {
	webhook domain.Webhook
	sealed  []byte
	deleted bool
}

// seal is a call of Seal: the plaintext it sealed, the webhook id it took as additional data, and its answer.
type seal struct {
	plaintext []byte
	id        uuid.UUID
	sealed    []byte
}

// deletion is a call of DeleteWebhook.
type deletion struct {
	id, by uuid.UUID
	at     time.Time
}

// bobsHook is hook as bob created it: acme's, his, on, its project and issue kinds on, its secret sealed under
// keyNow.
func bobsHook() domain.Webhook {
	by := bob
	return domain.Webhook{ID: hook, WorkspaceID: acme, URL: "https://example.com/hook", OwnerID: bob, Project: true, Issue: true,
		Active: true, SecretKeyID: keyNow, CreatedAt: created, UpdatedAt: created, CreatedByID: &by, UpdatedByID: &by}
}

// newWorld is acme, slug "acme", with bob's hook; alice is allowed every action as an admin; every address is
// admitted.
func newWorld() *world {
	return &world{
		names:  map[uuid.UUID]string{alice: "alice", bob: "bob", acme: "acme", hook: "hook"},
		slugs:  map[string]uuid.UUID{"acme": acme},
		rows:   map[uuid.UUID]*row{hook: {webhook: bobsHook(), sealed: bobsSealed}},
		decide: func(shared.Action, bool) (shared.Grant, error) { return admin, nil },
		admit:  func(string) error { return nil },
		keyID:  keyNow,
	}
}

// name is how the calls log id: "-" for the zero id, "new" for an id the world does not know, a created one's.
func (w *world) name(id uuid.UUID) string {
	if id == uuid.Nil() {
		return "-"
	}
	if n, ok := w.names[id]; ok {
		return n
	}
	return "new"
}

// note logs a call; log, one that takes no context, which only the transactions' beginnings and ends place.
func (w *world) note(ctx context.Context, format string, args ...any) {
	sharedtest.Note(ctx, &w.calls, format, args...)
}

func (w *world) log(format string, args ...any) {
	w.calls = append(w.calls, fmt.Sprintf(format, args...))
}

func (w *world) WorkspaceBySlug(ctx context.Context, slug string) (uuid.UUID, bool, error) {
	w.note(ctx, "WorkspaceBySlug %s", slug)
	id, found := w.slugs[slug]
	return id, found, nil
}

func (w *world) LockWorkspaceBySlug(ctx context.Context, slug string) (uuid.UUID, bool, error) {
	w.note(ctx, "LockWorkspaceBySlug %s", slug)
	slugs := w.slugs
	if w.slugsLocked != nil {
		slugs = w.slugsLocked
	}
	id, found := slugs[slug]
	return id, found, nil
}

func (w *world) ShareWorkspaceByID(ctx context.Context, id uuid.UUID) (bool, error) {
	w.note(ctx, "ShareWorkspaceByID %s", w.name(id))
	return !w.workspaceGone[id], nil
}

func (w *world) Authorize(ctx context.Context, actor shared.Actor, action shared.Action, t shared.Target) (shared.Grant, error) {
	w.note(ctx, "Authorize %s %s %s", w.name(actor.UserID), action, w.name(t.WorkspaceID))
	return w.decide(action, sharedtest.InTx(ctx))
}

func (w *world) ASCII(host string) (string, error) {
	w.log("ASCII %s", host)
	if strings.Contains(host, "_") {
		return "", errors.New("idna: disallowed rune")
	}
	return strings.ToLower(host), nil
}

func (w *world) Admit(ctx context.Context, url string) error {
	w.note(ctx, "Admit %s", url)
	return w.admit(url)
}

// Seal answers a value made of id and plaintext that holds neither: plaintext never reaches the store as it is.
func (w *world) Seal(plaintext []byte, id uuid.UUID) []byte {
	w.log("Seal %s", w.name(id))
	sum := sha256.Sum256(append(append([]byte("sealed "), id[:]...), plaintext...))
	w.seals = append(w.seals, seal{plaintext: slices.Clone(plaintext), id: id, sealed: sum[:]})
	return sum[:]
}

func (w *world) KeyID() [16]byte { return w.keyID }

// Open is no management use case's: a delivery's attempt alone opens a secret.
func (w *world) Open([]byte, uuid.UUID) ([]byte, error) { return nil, errors.New("not a delivery") }

// ListWebhooks lists acme's undeleted webhooks the newest first, then by id descending, as the store does.
func (w *world) ListWebhooks(ctx context.Context, workspace uuid.UUID) ([]domain.Webhook, error) {
	w.note(ctx, "ListWebhooks %s", w.name(workspace))
	var out []domain.Webhook
	for _, r := range w.rows {
		if !r.deleted && r.webhook.WorkspaceID == workspace {
			out = append(out, r.webhook)
		}
	}
	slices.SortFunc(out, func(a, b domain.Webhook) int {
		if c := b.CreatedAt.Compare(a.CreatedAt); c != 0 {
			return c
		}
		return strings.Compare(b.ID.String(), a.ID.String())
	})
	return out, nil
}

func (w *world) FindWebhook(ctx context.Context, id uuid.UUID) (domain.Webhook, bool, error) {
	w.note(ctx, "FindWebhook %s", w.name(id))
	r, found := w.rows[id]
	if !found || r.deleted {
		return domain.Webhook{}, false, nil
	}
	return r.webhook, true, nil
}

func (w *world) LockWebhook(ctx context.Context, id uuid.UUID) (domain.Webhook, bool, error) {
	w.note(ctx, "LockWebhook %s", w.name(id))
	r, found := w.rows[id]
	if !found || r.deleted || w.lockedGone[id] {
		return domain.Webhook{}, false, nil
	}
	if changed, ok := w.underLock[id]; ok {
		r.webhook = changed
	}
	return r.webhook, true, nil
}

func (w *world) InsertWebhook(ctx context.Context, wh domain.Webhook, sealed []byte) error {
	w.note(ctx, "InsertWebhook %s", w.name(wh.ID))
	if w.writeErr != nil {
		return w.writeErr
	}
	w.rows[wh.ID] = &row{webhook: wh, sealed: slices.Clone(sealed)}
	return nil
}

// UpdateWebhook writes a change's columns of its webhook: the type has no others to write.
func (w *world) UpdateWebhook(ctx context.Context, c app.Change) error {
	w.note(ctx, "UpdateWebhook %s", w.name(c.ID))
	w.changes = append(w.changes, c)
	if w.writeErr != nil {
		return w.writeErr
	}
	r := w.rows[c.ID]
	r.webhook.URL, r.webhook.Project, r.webhook.Issue, r.webhook.Cycle = c.URL, c.Project, c.Issue, c.Cycle
	r.webhook.Module, r.webhook.IssueComment, r.webhook.Active = c.Module, c.IssueComment, c.Active
	r.webhook.DisabledReason, r.webhook.ConsecutiveFailures, r.webhook.FailingSince, r.webhook.OwnerID = c.DisabledReason, c.ConsecutiveFailures, c.FailingSince, c.OwnerID
	r.webhook.UpdatedAt, r.webhook.UpdatedByID = c.UpdatedAt, c.UpdatedByID
	return nil
}

// RegenerateSecret writes a new secret's columns of its webhook.
func (w *world) RegenerateSecret(ctx context.Context, s app.NewSecret) error {
	w.note(ctx, "RegenerateSecret %s", w.name(s.ID))
	w.secrets = append(w.secrets, s)
	if w.writeErr != nil {
		return w.writeErr
	}
	r := w.rows[s.ID]
	r.sealed, r.webhook.SecretKeyID, r.webhook.OwnerID = slices.Clone(s.Sealed), s.KeyID, s.OwnerID
	r.webhook.Active, r.webhook.DisabledReason, r.webhook.ConsecutiveFailures, r.webhook.FailingSince = s.Active, s.DisabledReason, s.ConsecutiveFailures, s.FailingSince
	r.webhook.UpdatedAt, r.webhook.UpdatedByID = s.UpdatedAt, s.UpdatedByID
	return nil
}

func (w *world) DeleteWebhook(ctx context.Context, id uuid.UUID, at time.Time, by uuid.UUID) error {
	w.note(ctx, "DeleteWebhook %s by %s", w.name(id), w.name(by))
	w.deletions = append(w.deletions, deletion{id: id, by: by, at: at})
	if w.writeErr != nil {
		return w.writeErr
	}
	r := w.rows[id]
	r.deleted, r.webhook.UpdatedAt, r.webhook.UpdatedByID = true, at, &by
	return nil
}

// deps are the world's ports: its writes in its "write" transactions, its reads in its "read" ones.
func (w *world) deps() app.Deps {
	return app.Deps{Workspaces: w, Store: w, HostNames: w, Addresses: w, Sealer: w, Clock: sharedtest.Clock{At: moment, Log: &w.calls}, NewID: uuid.NewV7, Authorizer: w,
		Tx: &sharedtest.Tx{Log: &w.calls, Name: "write"}, ReadTx: &sharedtest.Tx{Log: &w.calls, Name: "read"}, MaxPerWorkspace: limit}
}

// as is ctx with alice, the caller.
func as(t *testing.T) context.Context {
	return shared.WithActor(t.Context(), shared.Actor{UserID: alice})
}

// decides makes the world's Authorize answer g and err, in a transaction or not.
func decides(g shared.Grant, err error) func(*world) {
	return func(w *world) { w.decide = func(shared.Action, bool) (shared.Grant, error) { return g, err } }
}

// decidesUnderTheLock makes the world's Authorize allow alice as an admin outside a transaction and answer err in
// one: what changed while a write's locks waited.
func decidesUnderTheLock(err error) func(*world) {
	return func(w *world) {
		w.decide = func(_ shared.Action, inTx bool) (shared.Grant, error) {
			if inTx {
				return shared.Grant{WorkspaceRole: shared.RoleMember}, err
			}
			return admin, nil
		}
	}
}

// admits makes the world's Addresses answer err for every URL.
func admits(err error) func(*world) {
	return func(w *world) { w.admit = func(string) error { return err } }
}

// wantCalls fails t unless the world's calls are want, in order.
func wantCalls(t *testing.T, w *world, want ...string) {
	t.Helper()
	if !reflect.DeepEqual(w.calls, want) {
		t.Errorf("calls:\n got %q\nwant %q", w.calls, want)
	}
}

// called tells whether the world logged a call that starts with prefix.
func called(w *world, prefix string) bool {
	return slices.ContainsFunc(w.calls, func(c string) bool { return strings.HasPrefix(c, prefix) })
}

// wroteNothing fails t unless the world sealed, inserted, changed and deleted nothing.
func wroteNothing(t *testing.T, w *world) {
	t.Helper()
	sharedtest.WantNone(t, w.calls, "Seal", "InsertWebhook", "UpdateWebhook", "RegenerateSecret", "DeleteWebhook")
}

// same is a check that err is want itself, the one value its code answers with.
func same(want error) func(*testing.T, error) {
	return func(t *testing.T, err error) {
		t.Helper()
		if err != want {
			t.Errorf("err = %v (%T); want %v itself", err, err, want)
		}
	}
}

// forbidden checks that err is the Authorizer's 403.
func forbidden(t *testing.T, err error) {
	t.Helper()
	if !errors.Is(err, shared.Forbidden()) {
		t.Errorf("err = %v; want forbidden", err)
	}
}

// invalidURL is a check that err is a 422 validation_failed with the one problem code on url.
func invalidURL(code string) func(*testing.T, error) {
	return func(t *testing.T, err error) {
		t.Helper()
		var e *shared.Error
		if !errors.As(err, &e) || e.Code != shared.CodeValidationFailed {
			t.Fatalf("err = %v; want validation_failed", err)
		}
		if len(e.Fields) != 1 || e.Fields[0].Field != "url" || e.Fields[0].Code != code {
			t.Errorf("fields = %+v; want url %s", e.Fields, code)
		}
	}
}

// wantSecret fails t unless s is a webhook's secret as shown: the prefix and 32 bytes in unpadded base64url.
func wantSecret(t *testing.T, s string) {
	t.Helper()
	raw, ok := strings.CutPrefix(s, domain.SecretPrefix)
	decoded, err := base64.RawURLEncoding.DecodeString(raw)
	if !ok || err != nil || len(decoded) != 32 || len(s) != 51 {
		t.Errorf("secret %q is not nrv_whs_ and 32 bytes in unpadded base64url", s)
	}
}

// holdsNoSecret fails t unless v, printed every way, holds none of secrets, nor any secret's prefix.
func holdsNoSecret(t *testing.T, v any, secrets ...[]byte) {
	t.Helper()
	for _, printed := range []string{fmt.Sprint(v), fmt.Sprintf("%+v", v), fmt.Sprintf("%#v", v), fmt.Sprintf("%x", v)} {
		if strings.Contains(printed, domain.SecretPrefix) {
			t.Errorf("%q holds a secret's prefix", printed)
		}
		for _, s := range secrets {
			if strings.Contains(printed, string(s)) || strings.Contains(printed, fmt.Sprintf("%x", s)) {
				t.Errorf("%q holds the secret %q", printed, s)
			}
		}
	}
}
