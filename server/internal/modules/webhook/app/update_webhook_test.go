package app_test

import (
	"bytes"
	"context"
	"reflect"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
	"github.com/open-nerve/NerveProject/server/internal/shared/sharedtest"
)

// update runs alice's change p of the webhook id, in w.
func update(t *testing.T, w *world, id uuid.UUID, p domain.Patch) (app.View, error) {
	return app.NewUpdateWebhook(w.deps()).Execute(as(t), id, p)
}

// keptSecret fails t unless hook's sealed secret and key id are as stored, and no secret was sealed or written: a
// change never writes them (M8 P2b spec §2.8); only a new secret does.
func keptSecret(t *testing.T, w *world) {
	t.Helper()
	r := w.rows[hook]
	if !bytes.Equal(r.sealed, bobsSealed) || r.webhook.SecretKeyID != keyNow || len(w.secrets) != 0 || len(w.seals) != 0 {
		t.Errorf("hook's secret: sealed %q, key id %v; new secrets %+v, seals %+v; want bob's, untouched", r.sealed, r.webhook.SecretKeyID,
			w.secrets, w.seals)
	}
}

// changedByAlice is wh as alice changed it at moment: hers from now on.
func changedByAlice(wh domain.Webhook) domain.Webhook {
	by := alice
	wh.OwnerID, wh.UpdatedAt, wh.UpdatedByID = alice, moment, &by
	return wh
}

// changeOf is what UpdateWebhook writes of wh.
func changeOf(wh domain.Webhook) app.Change {
	return app.Change{ID: wh.ID, URL: wh.URL, Project: wh.Project, Issue: wh.Issue, Cycle: wh.Cycle, Module: wh.Module,
		IssueComment: wh.IssueComment, Active: wh.Active, DisabledReason: wh.DisabledReason, ConsecutiveFailures: wh.ConsecutiveFailures,
		FailingSince: wh.FailingSince, OwnerID: wh.OwnerID, UpdatedAt: wh.UpdatedAt, UpdatedByID: wh.UpdatedByID}
}

// A change reads the webhook by its id without a lock and decides webhook.write on its workspace; then normalizes
// the URL its body gives and has Addresses admit it, outside any transaction; then, in its transaction, takes the
// workspace's row FOR SHARE and the webhook's FOR UPDATE, decides again, and only then reads the clock and writes
// the change's columns, never the sealed secret or its key id (M8 P2b spec §2.8, R3, R11). Another admin's real
// change makes him the webhook's owner (M8 design 3.6, R5); the answer is the webhook as written.
func TestChangingAWebhook(t *testing.T) {
	w := newWorld()
	got, err := update(t, w, hook, domain.Patch{URL: new(" HTTPS://Example.ORG/new "), Cycle: new(true)})
	if err != nil {
		t.Fatal(err)
	}
	wantCalls(t, w, "FindWebhook hook outside tx", "Authorize alice webhook.write acme outside tx", "ASCII Example.ORG", "Admit https://example.org/new outside tx",
		"Begin write", "ShareWorkspaceByID acme", "LockWebhook hook", "Authorize alice webhook.write acme", "Now", "UpdateWebhook hook", "Commit write")
	want := bobsHook()
	want.URL, want.Cycle = "https://example.org/new", true
	want = changedByAlice(want)
	if !reflect.DeepEqual(got, app.View{Webhook: want, SecretAvailable: true}) {
		t.Errorf("answered %+v\nwant %+v", got, want)
	}
	if !reflect.DeepEqual(w.changes, []app.Change{changeOf(want)}) || !reflect.DeepEqual(w.rows[hook].webhook, want) {
		t.Errorf("wrote %+v; want %+v", w.changes, changeOf(want))
	}
	keptSecret(t, w)
}

// Each field of a change, changed by another admin, takes the webhook over; changed by its owner, leaves it his
// (M8 design 3.6, M8 P2b spec R5). The change written is the whole of the webhook's change columns.
func TestEachRealChangeTakesTheWebhookOver(t *testing.T) {
	for _, tt := range []struct {
		name  string
		patch domain.Patch
		apply func(*domain.Webhook)
	}{
		{"url", domain.Patch{URL: new("https://example.com/other")}, func(wh *domain.Webhook) { wh.URL = "https://example.com/other" }},
		{"project", domain.Patch{Project: new(false)}, func(wh *domain.Webhook) { wh.Project = false }},
		{"issue", domain.Patch{Issue: new(false)}, func(wh *domain.Webhook) { wh.Issue = false }},
		{"cycle", domain.Patch{Cycle: new(true)}, func(wh *domain.Webhook) { wh.Cycle = true }},
		{"module", domain.Patch{Module: new(true)}, func(wh *domain.Webhook) { wh.Module = true }},
		{"issue_comment", domain.Patch{IssueComment: new(true)}, func(wh *domain.Webhook) { wh.IssueComment = true }},
		{"is_active", domain.Patch{Active: new(false)}, func(wh *domain.Webhook) { wh.Active = false }},
	} {
		for _, owner := range []uuid.UUID{bob, alice} {
			t.Run(tt.name+" owned by "+newWorld().name(owner), func(t *testing.T) {
				w := newWorld()
				w.rows[hook].webhook.OwnerID = owner
				got, err := update(t, w, hook, tt.patch)
				if err != nil {
					t.Fatal(err)
				}
				want := bobsHook()
				tt.apply(&want)
				want = changedByAlice(want)
				if got.OwnerID != alice || !reflect.DeepEqual(w.changes, []app.Change{changeOf(want)}) {
					t.Errorf("answered owner %s, wrote %+v; want alice's %+v", got.OwnerID, w.changes, changeOf(want))
				}
				keptSecret(t, w)
			})
		}
	}
}

// A change that leaves the webhook as it is, {} or each field as it is, the URL among them as given or once
// normalized, writes nothing and takes nothing over: the answer is the webhook as its lock read it, still bob's,
// last changed when it was (M8 P2b spec R5). A URL given, even as it is, is admitted (spec §2.8 step 3).
func TestAChangeThatChangesNothingWritesNothing(t *testing.T) {
	for _, tt := range []struct {
		name     string
		patch    domain.Patch
		admitted string
	}{
		{"{}", domain.Patch{}, ""},
		{"the url as it is", domain.Patch{URL: new("https://example.com/hook")}, "https://example.com/hook"},
		{"the url as it is once normalized", domain.Patch{URL: new(" HTTPS://EXAMPLE.com:443/hook")}, "https://example.com/hook"},
		{"project", domain.Patch{Project: new(true)}, ""},
		{"issue", domain.Patch{Issue: new(true)}, ""},
		{"cycle", domain.Patch{Cycle: new(false)}, ""},
		{"module", domain.Patch{Module: new(false)}, ""},
		{"issue_comment", domain.Patch{IssueComment: new(false)}, ""},
		{"is_active", domain.Patch{Active: new(true)}, ""},
		{"every field as it is", domain.Patch{URL: new("https://example.com/hook"), Project: new(true), Issue: new(true), Cycle: new(false),
			Module: new(false), IssueComment: new(false), Active: new(true)}, "https://example.com/hook"},
	} {
		t.Run(tt.name, func(t *testing.T) {
			w := newWorld()
			got, err := update(t, w, hook, tt.patch)
			if err != nil {
				t.Fatal(err)
			}
			if !reflect.DeepEqual(got, app.View{Webhook: bobsHook(), SecretAvailable: true}) {
				t.Errorf("answered %+v; want hook as it is, bob's", got)
			}
			sharedtest.WantNone(t, w.calls, "UpdateWebhook")
			if len(w.changes) != 0 || !reflect.DeepEqual(w.rows[hook].webhook, bobsHook()) {
				t.Errorf("wrote %+v; want nothing", w.changes)
			}
			if called(w, "Admit ") != (tt.admitted != "") || (tt.admitted != "" && !called(w, "Admit "+tt.admitted)) {
				t.Errorf("calls %q; want %q admitted", w.calls, tt.admitted)
			}
			keptSecret(t, w)
		})
	}
}

// A change applies to the webhook as its lock reads it: what another write committed while the lock waited, here
// carol's takeover that turned it off, is what the change changes, or, when the change leaves it as it is, what it
// answers (M8 P2b spec §2.8 step 4, 5).
func TestAChangeAppliesToTheWebhookAsItsLockReadsIt(t *testing.T) {
	carol := uuid.NewV7()
	meanwhile := bobsHook()
	meanwhile.OwnerID, meanwhile.Active = carol, false
	t.Run("changed", func(t *testing.T) {
		w := newWorld()
		w.underLock = map[uuid.UUID]domain.Webhook{hook: meanwhile}
		got, err := update(t, w, hook, domain.Patch{Module: new(true)})
		if err != nil {
			t.Fatal(err)
		}
		want := meanwhile
		want.Module = true
		want = changedByAlice(want)
		if !reflect.DeepEqual(got.Webhook, want) || !reflect.DeepEqual(w.changes, []app.Change{changeOf(want)}) {
			t.Errorf("answered %+v, wrote %+v; want %+v", got.Webhook, w.changes, want)
		}
	})
	t.Run("as it is", func(t *testing.T) {
		w := newWorld()
		w.underLock = map[uuid.UUID]domain.Webhook{hook: meanwhile}
		got, err := update(t, w, hook, domain.Patch{Active: new(false)})
		if err != nil {
			t.Fatal(err)
		}
		if !reflect.DeepEqual(got.Webhook, meanwhile) || len(w.changes) != 0 {
			t.Errorf("answered %+v, wrote %+v; want carol's, nothing written", got.Webhook, w.changes)
		}
	})
}

// Turning a webhook on clears its failures, the moment of the first (M8 P2d spec §2.3) and the reason it was off;
// turning it off leaves no reason and keeps its failures (M8 design 3.6, M8 P2b spec R6): the change written carries
// them.
func TestTurningAWebhookOnAndOff(t *testing.T) {
	off := bobsHook()
	off.Active, off.DisabledReason, off.ConsecutiveFailures, off.FailingSince = false, domain.DisabledFailures, 3, &created
	failing := bobsHook()
	failing.ConsecutiveFailures, failing.FailingSince = 2, &created
	for _, tt := range []struct {
		name       string
		stored     domain.Webhook
		active     bool
		wantOn     bool
		wantReason domain.DisabledReason
		wantFails  int
		wantSince  *time.Time
	}{
		{"on", off, true, true, "", 0, nil},
		{"off", failing, false, false, "", 2, &created},
	} {
		t.Run(tt.name, func(t *testing.T) {
			w := newWorld()
			w.rows[hook].webhook = tt.stored
			if _, err := update(t, w, hook, domain.Patch{Active: new(tt.active)}); err != nil {
				t.Fatal(err)
			}
			if len(w.changes) != 1 {
				t.Fatalf("wrote %+v; want one change", w.changes)
			}
			c := w.changes[0]
			if c.Active != tt.wantOn || c.DisabledReason != tt.wantReason || c.ConsecutiveFailures != tt.wantFails || c.FailingSince != tt.wantSince {
				t.Errorf("wrote %+v; want on %v, reason %q, failures %d since %v", c, tt.wantOn, tt.wantReason, tt.wantFails, tt.wantSince)
			}
		})
	}
}

// A change answers its 404 and its 403 before its body's problems, and its body's before any address is resolved,
// all before any lock (M8 P2b spec §2.8, R3): a caller refused is never resolved for, even with a bad URL; a URL
// whose syntax is refused, missing or too long is not resolved; an address Addresses refuses or cannot resolve, and
// any other error it answers, is the answer, and nothing is locked or written.
func TestTheRefusalOrderOfAChange(t *testing.T) {
	long := "https://example.com/" + strings.Repeat("a", 1005)
	member := shared.Grant{WorkspaceRole: shared.RoleMember}
	for _, tt := range []struct {
		name            string
		world           func(*world)
		url             string
		want            func(*testing.T, error)
		hosts, admitted bool // HostNames was asked; Addresses was
	}{
		{"bad url × no such webhook", func(w *world) { delete(w.rows, hook) }, "ftp://example.com/", same(domain.ErrNotFound), false, false},
		{"bad url × a deleted one", func(w *world) { w.rows[hook].deleted = true }, "ftp://example.com/", same(domain.ErrNotFound), false, false},
		{"bad url × its workspace not seen", decides(shared.Grant{}, shared.ErrNotVisible), "ftp://example.com/", same(domain.ErrNotFound), false, false},
		{"bad url × a role refused", decides(member, shared.Forbidden()), "ftp://example.com/", forbidden, false, false},
		{"good url × a role refused", decides(member, shared.Forbidden()), "https://example.com/", forbidden, false, false},
		{"missing", nil, " ", invalidURL(shared.FieldRequired), false, false},
		{"too long", nil, long, invalidURL(shared.FieldTooLong), true, false},
		{"bad syntax", nil, "https://user@example.com/", same(domain.ErrURLNotAllowed), false, false},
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
			got, err := update(t, w, hook, domain.Patch{URL: new(tt.url), Module: new(true)})
			tt.want(t, err)
			if !reflect.DeepEqual(got, app.View{}) {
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

// A change that gives no URL resolves nothing: an address that Addresses would refuse now is not asked about.
func TestAChangeWithoutAURLResolvesNothing(t *testing.T) {
	w := newWorld()
	admits(domain.ErrURLUnresolvable)(w)
	got, err := update(t, w, hook, domain.Patch{Module: new(true)})
	if err != nil || !got.Module || got.OwnerID != alice {
		t.Fatalf("answered %+v, %v; want the module kind on, alice's", got, err)
	}
	sharedtest.WantNone(t, w.calls, "ASCII", "Admit")
}

// Under its locks, a change decides again on the webhook as its lock reads it (M8 P2b spec §2.8 step 4): one
// deleted while the lock waited, or of a workspace deleted meanwhile or no longer seen, is webhook.not_found; a
// demotion committed before the lock is 403; and nothing is written. Its URL was admitted before, outside the
// transaction.
func TestAChangeDecidesAgainUnderItsLocks(t *testing.T) {
	for _, tt := range []struct {
		name  string
		world func(*world)
		want  func(*testing.T, error)
	}{
		{"the webhook deleted meanwhile", func(w *world) { w.lockedGone = map[uuid.UUID]bool{hook: true} }, same(domain.ErrNotFound)},
		{"its workspace deleted meanwhile", func(w *world) { w.workspaceGone = map[uuid.UUID]bool{acme: true} }, same(domain.ErrNotFound)},
		{"no longer seen", decidesUnderTheLock(shared.ErrNotVisible), same(domain.ErrNotFound)},
		{"demoted meanwhile", decidesUnderTheLock(shared.Forbidden()), forbidden},
	} {
		t.Run(tt.name, func(t *testing.T) {
			w := newWorld()
			tt.world(w)
			_, err := update(t, w, hook, domain.Patch{URL: new("https://example.com/new")})
			tt.want(t, err)
			wroteNothing(t, w)
			if !called(w, "Admit https://example.com/new") || !called(w, "ShareWorkspaceByID acme") {
				t.Errorf("calls %q; want the URL admitted and the locks taken", w.calls)
			}
			keptSecret(t, w)
		})
	}
}

// A URL another undeleted webhook of the workspace has is the store's domain.ErrURLTaken, answered as it is (M8 P2b
// spec §2.8 step 6, R11).
func TestAChangeToATakenURL(t *testing.T) {
	w := newWorld()
	w.writeErr = domain.ErrURLTaken
	got, err := update(t, w, hook, domain.Patch{URL: new("https://example.com/taken")})
	if err != domain.ErrURLTaken || !reflect.DeepEqual(got, app.View{}) {
		t.Errorf("err = %v, answered %+v; want webhook.url_taken itself and nothing", err, got)
	}
}
