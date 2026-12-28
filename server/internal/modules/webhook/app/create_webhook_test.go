package app_test

import (
	"bytes"
	"context"
	"errors"
	"reflect"
	"strings"
	"testing"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
	"github.com/open-nerve/NerveProject/server/internal/shared/sharedtest"
)

// create runs alice's creation n in the workspace slug names, in w.
func create(t *testing.T, w *world, slug string, n app.NewWebhook) (app.WithSecret, error) {
	return app.NewCreateWebhook(w.deps()).Execute(as(t), slug, n)
}

// A creation reads the workspace its slug names without a lock and decides webhook.write on it; then normalizes the
// URL its body gives, its host through HostNames, counts the workspace's webhooks and has Addresses admit the URL,
// outside any transaction; then, in its transaction, takes the workspace's row FOR NO KEY UPDATE as its slug names it
// now, decides again, counts again, and only then reads the clock, seals a new secret with the new webhook's id as its
// additional data and inserts the webhook (M8 P2c spec R23): the caller's,
// created and last changed by him at that moment, under the sealer's key id (M8 P2b spec §2.8, R3, R11). It
// answers the webhook, its secret available, and its secret, the one time it is shown: the plaintext Seal sealed,
// which the store never gets, only what Seal answered.
func TestCreatingAWebhook(t *testing.T) {
	w := newWorld()
	got, err := create(t, w, "acme", app.NewWebhook{URL: "  HTTPS://Example.COM:443/h?x=1  ", Cycle: true, IssueComment: true, Active: true})
	if err != nil {
		t.Fatal(err)
	}
	wantCalls(t, w, "WorkspaceBySlug acme outside tx", "Authorize alice webhook.write acme outside tx", "ASCII Example.COM", "CountWebhooks acme outside tx", "Admit https://example.com/h?x=1 outside tx",
		"Begin write", "LockWorkspaceBySlug acme", "Authorize alice webhook.write acme", "CountWebhooks acme", "Now", "Seal new", "InsertWebhook new", "Commit write")
	by := alice
	want := domain.Webhook{ID: got.ID, WorkspaceID: acme, URL: "https://example.com/h?x=1", OwnerID: alice, Cycle: true, IssueComment: true,
		Active: true, SecretKeyID: keyNow, CreatedAt: moment, UpdatedAt: moment, CreatedByID: &by, UpdatedByID: &by}
	if !reflect.DeepEqual(got.View, app.View{Webhook: want, SecretAvailable: true}) {
		t.Errorf("answered %+v\nwant %+v", got.View, want)
	}
	if got.ID == uuid.Nil() || got.ID == hook {
		t.Errorf("the new webhook's id %s", got.ID)
	}
	wantSecret(t, got.Secret)
	if len(w.seals) != 1 || w.seals[0].id != got.ID || string(w.seals[0].plaintext) != got.Secret {
		t.Fatalf("seals %+v; want the answered secret sealed once with the new webhook's id %s", w.seals, got.ID)
	}
	stored := w.rows[got.ID]
	if stored == nil || !reflect.DeepEqual(stored.webhook, want) || !bytes.Equal(stored.sealed, w.seals[0].sealed) {
		t.Errorf("stored %+v; want the answered webhook and what Seal answered", stored)
	}
	if bytes.Contains(stored.sealed, []byte(got.Secret)) {
		t.Error("the store got the secret as it is")
	}
}

// The body's five kinds and whether it is on are the webhook's as given, each way (M8 P2b spec §2.10).
func TestACreationTakesTheBodysKinds(t *testing.T) {
	for _, n := range []app.NewWebhook{
		{URL: "https://example.com/a", Project: true, Issue: true, Cycle: true, Module: true, IssueComment: true, Active: true},
		{URL: "https://example.com/b", Module: true},
	} {
		w := newWorld()
		got, err := create(t, w, "acme", n)
		if err != nil {
			t.Fatal(err)
		}
		g := got.Webhook
		kinds := app.NewWebhook{URL: g.URL, Project: g.Project, Issue: g.Issue, Cycle: g.Cycle, Module: g.Module, IssueComment: g.IssueComment, Active: g.Active}
		if kinds != n || !reflect.DeepEqual(w.rows[got.ID].webhook, g) {
			t.Errorf("created %+v, stored %+v; want %+v", g, w.rows[got.ID].webhook, n)
		}
	}
}

// Each creation draws its own secret (crypto/rand) and seals it with its own webhook's id.
func TestEachCreationHasItsOwnSecret(t *testing.T) {
	w := newWorld()
	first, err := create(t, w, "acme", app.NewWebhook{URL: "https://example.com/1", Active: true})
	if err != nil {
		t.Fatal(err)
	}
	second, err := create(t, w, "acme", app.NewWebhook{URL: "https://example.com/2", Active: true})
	if err != nil {
		t.Fatal(err)
	}
	if first.Secret == second.Secret || first.ID == second.ID {
		t.Errorf("two creations answered the secret %q and the id %s twice", first.Secret, first.ID)
	}
	if len(w.seals) != 2 || w.seals[0].id != first.ID || w.seals[1].id != second.ID || bytes.Equal(w.seals[0].sealed, w.seals[1].sealed) {
		t.Errorf("seals %+v; want each secret sealed with its own webhook's id", w.seals)
	}
}

// A creation answers its 404 and its 403 before its body's problems, and its body's before any address is resolved,
// all before any lock (M8 P2b spec §2.8, R3): a caller refused is never resolved for, even with a bad URL, and a URL
// whose syntax is refused, missing or too long is not resolved. An address Addresses refuses, or cannot resolve, and
// any other error it answers, is the answer, and no lock is taken.
func TestTheRefusalOrderOfACreation(t *testing.T) {
	long := "https://example.com/" + strings.Repeat("a", 1005)
	for _, tt := range []struct {
		name            string
		world           func(*world)
		url             string
		want            func(*testing.T, error)
		hosts, admitted bool // HostNames was asked; Addresses was
	}{
		{"bad url × no such workspace", func(w *world) { delete(w.slugs, "acme") }, "ftp://example.com/", same(domain.ErrWorkspaceNotFound), false, false},
		{"bad url × a workspace not seen", decides(shared.Grant{}, shared.ErrNotVisible), "ftp://example.com/", same(domain.ErrWorkspaceNotFound), false, false},
		{"bad url × a role refused", decides(shared.Grant{WorkspaceRole: shared.RoleMember}, shared.Forbidden()), "ftp://example.com/", forbidden, false, false},
		{"missing × a role refused", decides(shared.Grant{WorkspaceRole: shared.RoleGuest}, shared.Forbidden()), " ", forbidden, false, false},
		{"good url × a role refused", decides(shared.Grant{WorkspaceRole: shared.RoleMember}, shared.Forbidden()), "https://example.com/", forbidden, false, false},
		{"missing", nil, "  ", invalidURL(shared.FieldRequired), false, false},
		{"too long", nil, long, invalidURL(shared.FieldTooLong), true, false},
		{"bad syntax", nil, "ftp://example.com/", same(domain.ErrURLNotAllowed), false, false},
		{"a host IDNA refuses", nil, "https://under_score.example/", same(domain.ErrURLNotAllowed), true, false},
		{"an address not allowed", admits(domain.ErrURLNotAllowed), "https://example.com/", same(domain.ErrURLNotAllowed), true, true},
		{"unresolvable", admits(domain.ErrURLUnresolvable), "https://example.com/", same(domain.ErrURLUnresolvable), true, true},
		{"the caller gone while resolving", admits(context.Canceled), "https://example.com/", same(context.Canceled), true, true},
	} {
		t.Run(tt.name, func(t *testing.T) {
			w := newWorld()
			if tt.world != nil {
				tt.world(w)
			}
			got, err := create(t, w, "acme", app.NewWebhook{URL: tt.url, Active: true})
			tt.want(t, err)
			if !reflect.DeepEqual(got, app.WithSecret{}) {
				t.Errorf("answered %+v", got)
			}
			wroteNothing(t, w)
			sharedtest.WantNone(t, w.calls, "Begin")
			if called(w, "ASCII ") != tt.hosts || called(w, "Admit ") != tt.admitted {
				t.Errorf("calls %q; want HostNames asked %v, Addresses %v", w.calls, tt.hosts, tt.admitted)
			}
		})
	}
}

// Under its lock, a creation decides again on the workspace as its slug names it then (M8 P2b spec §2.8 step 4):
// one deleted while the lock waited, or no longer seen, is workspace.not_found; a demotion committed before the lock
// is 403; and nothing is sealed or written. The URL was admitted before, outside the transaction.
func TestACreationDecidesAgainUnderItsLock(t *testing.T) {
	for _, tt := range []struct {
		name  string
		world func(*world)
		want  func(*testing.T, error)
	}{
		{"the workspace deleted meanwhile", func(w *world) { w.slugsLocked = map[string]uuid.UUID{} }, same(domain.ErrWorkspaceNotFound)},
		{"no longer seen", decidesUnderTheLock(shared.ErrNotVisible), same(domain.ErrWorkspaceNotFound)},
		{"demoted meanwhile", decidesUnderTheLock(shared.Forbidden()), forbidden},
	} {
		t.Run(tt.name, func(t *testing.T) {
			w := newWorld()
			tt.world(w)
			_, err := create(t, w, "acme", app.NewWebhook{URL: "https://example.com/new", Active: true})
			tt.want(t, err)
			wroteNothing(t, w)
			if !called(w, "Admit https://example.com/new") || !called(w, "LockWorkspaceBySlug acme") {
				t.Errorf("calls %q; want the URL admitted and the lock taken", w.calls)
			}
		})
	}
}

// A URL another undeleted webhook of the workspace has is the store's domain.ErrURLTaken, answered as it is (M8 P2b
// spec §2.8 step 6, R11); any other error of the store too, and it holds no secret: an error is logged.
func TestACreationsFailedInsert(t *testing.T) {
	for _, writeErr := range []error{domain.ErrURLTaken, errors.New("insert failed")} {
		w := newWorld()
		w.writeErr = writeErr
		got, err := create(t, w, "acme", app.NewWebhook{URL: "https://example.com/hook", Active: true})
		if !errors.Is(err, writeErr) || !reflect.DeepEqual(got, app.WithSecret{}) {
			t.Errorf("err = %v, answered %+v; want %v and nothing", err, got, writeErr)
		}
		if len(w.seals) != 1 {
			t.Fatalf("seals %+v; want one", w.seals)
		}
		holdsNoSecret(t, err, w.seals[0].plaintext)
		holdsNoSecret(t, err.Error(), w.seals[0].plaintext)
	}
}

// What a creation answered once, its secret, no read answers again: the list's and the get's views hold neither it
// nor its prefix (M8 P2b spec §2.8, R15).
func TestReadsNeverAnswerACreatedSecret(t *testing.T) {
	w := newWorld()
	created, err := create(t, w, "acme", app.NewWebhook{URL: "https://example.com/new", Active: true})
	if err != nil {
		t.Fatal(err)
	}
	views, err := app.NewListWebhooks(w.deps()).Execute(as(t), "acme")
	if err != nil || len(views) != 2 {
		t.Fatalf("listed %+v, %v; want two", views, err)
	}
	view, err := app.NewGetWebhook(w.deps()).Execute(as(t), created.ID)
	if err != nil || !reflect.DeepEqual(view, created.View) {
		t.Fatalf("got %+v, %v; want %+v", view, err, created.View)
	}
	holdsNoSecret(t, views, []byte(created.Secret))
	holdsNoSecret(t, view, []byte(created.Secret))
}

// addHooks gives the workspace n more of bob's webhooks, each to a URL of its own, deleted or not.
func addHooks(w *world, workspace uuid.UUID, n int, deleted bool) {
	for range n {
		h := bobsHook()
		h.ID, h.WorkspaceID = uuid.NewV7(), workspace
		h.URL = "https://example.com/" + h.ID.String()
		w.rows[h.ID] = &row{webhook: h, sealed: bobsSealed, deleted: deleted}
	}
}

// A workspace has at most webhook.max_per_workspace undeleted webhooks, those off among them (M8 P2c spec R23): a
// creation in acme with as many is webhook.limit_reached once its URL is checked and before its address is resolved,
// taking no lock and writing nothing. A role refused, a workspace not seen and a URL refused are answered before the
// count: only an admin learns of the limit, and the limit's answer never hides a bad URL.
func TestACreationAtTheLimit(t *testing.T) {
	full := func(w *world) { addHooks(w, acme, limit-1, false) }
	for _, tt := range []struct {
		name    string
		world   []func(*world)
		url     string
		want    func(*testing.T, error)
		counted bool
	}{
		{"at the limit", []func(*world){full}, "https://example.com/new", same(domain.ErrLimitReached), true},
		{"at the limit, one of them off", []func(*world){full, func(w *world) { w.rows[hook].webhook.Active = false }}, "https://example.com/new",
			same(domain.ErrLimitReached), true},
		{"a role refused", []func(*world){full, decides(shared.Grant{WorkspaceRole: shared.RoleMember}, shared.Forbidden())},
			"https://example.com/new", forbidden, false},
		{"a workspace not seen", []func(*world){full, decides(shared.Grant{}, shared.ErrNotVisible)}, "https://example.com/new",
			same(domain.ErrWorkspaceNotFound), false},
		{"a URL refused", []func(*world){full}, "ftp://example.com/", same(domain.ErrURLNotAllowed), false},
	} {
		t.Run(tt.name, func(t *testing.T) {
			w := newWorld()
			for _, set := range tt.world {
				set(w)
			}
			_, err := create(t, w, "acme", app.NewWebhook{URL: tt.url, Active: true})
			tt.want(t, err)
			wroteNothing(t, w)
			if called(w, "CountWebhooks ") != tt.counted {
				t.Errorf("calls %q; want counted %v", w.calls, tt.counted)
			}
			sharedtest.WantNone(t, w.calls, "Admit", "Begin")
		})
	}
}

// Deleted webhooks and another workspace's are not counted: acme, with one webhook fewer than the limit undeleted,
// creates its last.
func TestACreationBelowTheLimit(t *testing.T) {
	w := newWorld()
	addHooks(w, acme, limit-2, false)
	addHooks(w, acme, limit, true)
	addHooks(w, uuid.NewV7(), limit, false)
	got, err := create(t, w, "acme", app.NewWebhook{URL: "https://example.com/last", Active: true})
	if err != nil || w.rows[got.ID] == nil {
		t.Fatalf("created %+v, %v; want the fifth webhook of acme", got, err)
	}
}

// The count under the lock is the one that decides (M8 P2c spec R23): another creation committed while this one
// resolved its address gives acme its fifth webhook, so this one, counting again under acme's row, after its decision,
// is webhook.limit_reached, sealing and writing nothing.
func TestACreationCountsAgainUnderItsLock(t *testing.T) {
	w := newWorld()
	addHooks(w, acme, limit-2, false)
	w.admit = func(string) error { addHooks(w, acme, 1, false); return nil }
	_, err := create(t, w, "acme", app.NewWebhook{URL: "https://example.com/new", Active: true})
	same(domain.ErrLimitReached)(t, err)
	wantCalls(t, w, "WorkspaceBySlug acme outside tx", "Authorize alice webhook.write acme outside tx", "ASCII example.com", "CountWebhooks acme outside tx", "Admit https://example.com/new outside tx",
		"Begin write", "LockWorkspaceBySlug acme", "Authorize alice webhook.write acme", "CountWebhooks acme", "Rollback write")
	wroteNothing(t, w)
}
