package app_test

import (
	"bytes"
	"encoding/json"
	"errors"
	"maps"
	"reflect"
	"slices"
	"strings"
	"testing"
	"time"
	"unicode/utf8"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// An attempt runs in turn (M8 design 3.3, M8 P2c spec §2.10, R10, re-106 m6): a short write transaction that reads the
// webhook, decides on its owner and opens its secret; once it has committed, the render as that owner in a read-only
// snapshot of its own (ReadTx); the POST outside any transaction; then a short write transaction that logs the request
// and clears the failures. No phase begins inside another: no request holds a transaction or a connection, and the
// recheck and the render never hold two connections at once.
func TestAnAttemptRechecksRendersPostsAndLogsInTurn(t *testing.T) {
	c := newCourier()
	if outcome, err := run(t, c, attempt(1, 6)); outcome != app.Ended || err != nil {
		t.Fatalf("Execute = %v, %v; want Ended, nil", outcome, err)
	}
	wantPhases(t, c, slices.Concat(recheck, rendering, []string{"post", "begin write", "log bob", "clear hook", "end write"})...)
}

// The request is the envelope of the event and the data rendered, serialized once, so that what is signed, sent and
// logged are the same bytes (M8 design 3.2, 3.4, M8 P2c spec §2.5, §2.10 step 5): to the webhook's URL, with exactly
// five headers, JSON, the release's User-Agent, the external type, the delivery's id, which each attempt shares, and
// the signature of the body at the runtime clock's moment, keyed with the secret opened.
func TestAnAttemptPostsTheSignedEnvelopeWithFiveHeaders(t *testing.T) {
	c := newCourier()
	a := attempt(2, 6)
	if _, err := run(t, c, a); err != nil {
		t.Fatal(err)
	}
	body, err := domain.Envelope(a.Event, rendered)
	if err != nil {
		t.Fatal(err)
	}
	want := map[string]string{"Content-Type": "application/json", "User-Agent": "Nerve-Webhook/1.2.3", "X-Nerve-Event": "issue.updated",
		"X-Nerve-Delivery": deliveryID.String(), "X-Nerve-Signature": domain.Sign(bobsSecret, sentAt, body)}
	if len(c.sent) != 1 || c.sent[0].url != "https://example.com/hook" || !bytes.Equal(c.sent[0].body, body) || !maps.Equal(c.sent[0].header, want) {
		t.Fatalf("sent %+v; want once to the hook's URL\n%s\nwith %v", c.sent, body, want)
	}
}

// The log row is the request sent and its answer (M8 design 3.7, M8 P2c spec §2.10 step 6): its webhook; the owner the
// recheck read and rendered for; the delivery, the event and the job's attempt; the URL, the five headers and the body
// sent, whole; the status and the body answered; how long the request took on the runtime clock; and the business
// clock's moment. It holds no secret.
func TestAnAttemptLogsItsRequestAndItsAnswer(t *testing.T) {
	c := newCourier()
	c.answer = app.Answer{Status: 201, Body: []byte(`{"ok":true}`)}
	a := attempt(2, 6)
	if _, err := run(t, c, a); err != nil {
		t.Fatal(err)
	}
	body, _ := domain.Envelope(a.Event, rendered)
	status, answered := 201, `{"ok":true}`
	want := app.DeliveryLog{ID: logID, WebhookID: hook, OwnerID: bob, DeliveryID: deliveryID, EventID: eventID, EventType: "issue.updated",
		Attempt: 2, RequestURL: "https://example.com/hook", RequestHeaders: c.sent[0].header, RequestBody: string(body),
		ResponseStatus: &status, ResponseBody: &answered, DurationMS: 1500, CreatedAt: moment}
	if len(c.logs) != 1 || !reflect.DeepEqual(c.logs[0], want) {
		t.Fatalf("logged %+v; want %+v", c.logs, want)
	}
	holdsNoSecret(t, c.logs, []byte(bobsSecret))
}

// Seven ends send no request, log nothing and count nothing (M8 design 3.3, 3.6, 3.7, M8 P2c spec §2.10): the master
// switch off reads nothing at all; the webhook's row purged, or deleted, off or not taking the event's kind, ends the
// recheck; its owner no longer the workspace's admin, unseen or refused, turns it off for owner_not_admin, and a secret
// that does not open for secret_unavailable, each on the facts read, its owner and its key id, so that a takeover or a
// new secret since stands (re-106 m5); a resource its owner does not read ends the attempt after the render.
func TestSevenEndsSendNothingAndLogNothing(t *testing.T) {
	read := []string{"begin write", "hook hook", "end write"}
	decided := []string{"begin write", "hook hook", "authorize bob webhook.write acme"}
	for _, tt := range []struct {
		name     string
		set      func(c *courier)
		calls    []string
		disabled []disabled
	}{
		{"the switch off", func(c *courier) { c.off = true }, nil, nil},
		{"the row purged", func(c *courier) { c.found = false }, read, nil},
		{"deleted", func(c *courier) { c.hook.DeletedAt = &created }, read, nil},
		{"off", func(c *courier) { c.hook.Active = false }, read, nil},
		{"not taking the kind", func(c *courier) { c.hook.Issue = false }, read, nil},
		{"its owner unseen", func(c *courier) { c.refuse = shared.ErrNotVisible },
			append(slices.Clone(decided), "disable hook owner_not_admin", "end write"), []disabled{{domain.DisabledOwnerNotAdmin, bob, keyNow}}},
		{"its owner refused", func(c *courier) { c.refuse = shared.Forbidden() },
			append(slices.Clone(decided), "disable hook owner_not_admin", "end write"), []disabled{{domain.DisabledOwnerNotAdmin, bob, keyNow}}},
		{"its secret not opening", func(c *courier) { c.openErr, c.hook.SecretKeyID = errors.New("message authentication failed"), keyOld },
			append(slices.Clone(decided), "open hook", "disable hook secret_unavailable", "end write"),
			[]disabled{{domain.DisabledSecretUnavailable, bob, keyOld}}},
		{"the resource hidden", func(c *courier) { c.rendering = shared.Rendering{Seen: shared.RenderHidden} }, slices.Concat(recheck, rendering), nil},
	} {
		t.Run(tt.name, func(t *testing.T) {
			c := newCourier()
			tt.set(c)
			if outcome, err := run(t, c, attempt(1, 6)); outcome != app.Ended || err != nil {
				t.Errorf("Execute = %v, %v; want Ended, nil", outcome, err)
			}
			wantPhases(t, c, tt.calls...)
			if !slices.Equal(c.disabled, tt.disabled) || len(c.sent) != 0 || len(c.logs) != 0 || len(c.failures) != 0 {
				t.Errorf("disabled %+v, sent %d, logged %d, counted %d; want disabled %+v and nothing else", c.disabled, len(c.sent), len(c.logs),
					len(c.failures), tt.disabled)
			}
		})
	}
}

// A deleted resource its owner still reads is delivered as its ids (M8 design 3.2, 3.6's table): a work item's
// {id, project_id}, the project its render port answered; a comment's with its work item too.
func TestAGoneResourceIsDeliveredAsItsIDs(t *testing.T) {
	for _, tt := range []struct {
		kind domain.Kind
		id   uuid.UUID
		want map[string]string
	}{
		{domain.KindIssue, item, map[string]string{"id": item.String(), "project_id": project.String()}},
		{domain.KindIssueComment, note, map[string]string{"id": note.String(), "project_id": project.String(), "issue_id": item.String()}},
	} {
		c := newCourier()
		c.hook.IssueComment = true
		c.rendering = shared.Rendering{Seen: shared.RenderGone, ProjectID: project, IssueID: item}
		a := attempt(1, 6)
		a.Event.Resource = domain.Resource{Kind: tt.kind, ID: tt.id}
		if _, err := run(t, c, a); err != nil || len(c.sent) != 1 {
			t.Fatalf("%s: %v, sent %d; want one request", tt.kind, err, len(c.sent))
		}
		var body struct {
			Data map[string]string `json:"data"`
		}
		if err := json.Unmarshal(c.sent[0].body, &body); err != nil || !maps.Equal(body.Data, tt.want) {
			t.Errorf("%s: data %v, %v; want %v", tt.kind, body.Data, err, tt.want)
		}
	}
}

// An attempt that cannot take its webhook's place, or one of its workspace's, is no attempt (M8 P2c spec §2.10 step 2,
// R12, re-106 I2 (a)): it answers Later, which snoozes its job, before it reads anything; another workspace's delivery
// goes on.
func TestATakenPlaceAnswersLaterAndReadsNothing(t *testing.T) {
	t.Run("the webhook's", func(t *testing.T) {
		l, c := app.NewLimiter(4), newCourier()
		take(t, l, hook, globex)
		if outcome, err := c.deliver(l).Execute(t.Context(), attempt(1, 6)); outcome != app.Later || err != nil || len(c.calls) != 0 {
			t.Errorf("Execute = %v, %v, calls %q; want Later, nil and no call", outcome, err, c.calls)
		}
	})
	t.Run("its workspace's", func(t *testing.T) {
		l, c := app.NewLimiter(2), newCourier()
		take(t, l, uuid.NewV7(), acme)
		take(t, l, uuid.NewV7(), acme)
		if outcome, err := c.deliver(l).Execute(t.Context(), attempt(1, 6)); outcome != app.Later || err != nil || len(c.calls) != 0 {
			t.Errorf("Execute = %v, %v, calls %q; want Later, nil and no call", outcome, err, c.calls)
		}
		other := newCourier()
		other.hook.WorkspaceID = globex
		a := attempt(1, 6)
		a.Event.WorkspaceID = globex
		if outcome, err := other.deliver(l).Execute(t.Context(), a); outcome != app.Ended || err != nil || len(other.sent) != 1 {
			t.Errorf("globex's: Execute = %v, %v, sent %d; want Ended, nil, sent once", outcome, err, len(other.sent))
		}
	})
}

// The places are given back however the attempt ends (re-106 m4): after the Poster or the Renderer panicked, which
// River recovers, after a phase failed and after an end, both are free again, the webhook's for its next delivery and
// the workspace's for another webhook's.
func TestAnAttemptGivesItsPlacesBackHoweverItEnds(t *testing.T) {
	failed := errors.New("failed")
	for _, tt := range []struct {
		name string
		set  func(c *courier)
	}{
		{"the Poster panicked", func(c *courier) { c.inPost = func() { panic("the Poster") } }},
		{"the Renderer panicked", func(c *courier) { c.inRender = func() { panic("the Renderer") } }},
		{"the recheck failed", func(c *courier) { c.hookErr = failed }},
		{"the log failed", func(c *courier) { c.logErr = failed }},
		{"delivered", func(*courier) {}},
		{"the resource hidden", func(c *courier) { c.rendering = shared.Rendering{Seen: shared.RenderHidden} }},
	} {
		t.Run(tt.name, func(t *testing.T) {
			l, c := app.NewLimiter(1), newCourier()
			tt.set(c)
			func() {
				defer func() { _ = recover() }()
				_, _ = c.deliver(l).Execute(t.Context(), attempt(1, 6))
			}()
			take(t, l, hook, globex)()
			take(t, l, uuid.NewV7(), acme)()
		})
	}
}

// A phase that fails fails the attempt, which River tries again (M8 P2c spec §2.10): the recheck's read or the render
// before any request, and the log's write after it; the error is the attempt's.
func TestAFailedPhaseIsTheAttemptsError(t *testing.T) {
	failed := errors.New("failed")
	for _, tt := range []struct {
		name string
		set  func(c *courier)
		sent int
	}{
		{"the recheck", func(c *courier) { c.hookErr = failed }, 0},
		{"the owner's decision", func(c *courier) { c.refuse = failed }, 0},
		{"the render", func(c *courier) { c.renderErr = failed }, 0},
		{"the log", func(c *courier) { c.logErr = failed }, 1},
	} {
		c := newCourier()
		tt.set(c)
		if outcome, err := run(t, c, attempt(1, 6)); outcome != app.Retry || !errors.Is(err, failed) || len(c.sent) != tt.sent || len(c.disabled) != 0 {
			t.Errorf("%s: Execute = %v, %v, sent %d, disabled %v; want Retry, its error, sent %d", tt.name, outcome, err, len(c.sent), c.disabled, tt.sent)
		}
	}
}

// What the receiver answered decides the attempt (M8 design 3.3, M8 P2c spec §2.10 step 6, R11, re-106 I3): a 2xx
// succeeds and clears the failures; any other status, a 3xx not followed, a 5xx, one past 599 as net/http hands it
// back, and a timeout or an unreachable receiver fail and River tries again; an address blocked when dialed stops.
// Every failure counts one, at the business clock's moment, with webhook.disable_after; it is final, which alone
// judges the window, on the job's last attempt (its row's Attempt reaching its MaxAttempts, not the config's, re-106
// m3) or when blocked (M8 P2d spec §2.3, R7, R13, re-107 I5). Each is logged first, its status as it came or its kind
// of error.
func TestTheAnswerDecidesTheOutcome(t *testing.T) {
	for _, tt := range []struct {
		name    string
		answer  app.Answer
		attempt app.Attempt
		outcome app.Outcome
		final   bool
	}{
		{"200", app.Answer{Status: 200}, attempt(1, 6), app.Ended, false},
		{"299 at the last attempt", app.Answer{Status: 299}, attempt(6, 6), app.Ended, false},
		{"302", app.Answer{Status: 302}, attempt(1, 6), app.Retry, false},
		{"500", app.Answer{Status: 500}, attempt(2, 6), app.Retry, false},
		{"500, the third of six", app.Answer{Status: 500}, attempt(3, 6), app.Retry, false},
		{"999", app.Answer{Status: 999}, attempt(1, 6), app.Retry, false},
		{"199", app.Answer{Status: 199}, attempt(1, 6), app.Retry, false},
		{"a timeout", app.Answer{Error: app.ErrorTimeout}, attempt(1, 6), app.Retry, false},
		{"unreachable", app.Answer{Error: app.ErrorUnreachable}, attempt(5, 6), app.Retry, false},
		{"500 at the last attempt", app.Answer{Status: 500}, attempt(6, 6), app.Retry, true},
		{"unreachable at the last attempt", app.Answer{Error: app.ErrorUnreachable}, attempt(6, 6), app.Retry, true},
		{"blocked", app.Answer{Error: app.ErrorBlocked}, attempt(1, 6), app.Stop, true},
		{"blocked at the last attempt", app.Answer{Error: app.ErrorBlocked}, attempt(6, 6), app.Stop, true},
	} {
		t.Run(tt.name, func(t *testing.T) {
			c := newCourier()
			c.answer = tt.answer
			outcome, err := run(t, c, tt.attempt)
			if outcome != tt.outcome || (err == nil) != (outcome == app.Ended) {
				t.Errorf("Execute = %v, %v; want %v, an error unless it ended", outcome, err, tt.outcome)
			}
			after, counted := []string{"clear hook"}, []failure(nil)
			if tt.outcome != app.Ended {
				after, counted = []string{"fail hook"}, []failure{{moment, time.Hour, tt.final}}
			}
			wantPhases(t, c, slices.Concat(recheck, rendering, []string{"post", "begin write", "log bob"}, after, []string{"end write"})...)
			if !slices.Equal(c.failures, counted) {
				t.Errorf("counted %+v; want %+v", c.failures, counted)
			}
			l := c.logs[0]
			if tt.answer.Error != "" {
				if l.ErrorKind != tt.answer.Error || l.ResponseStatus != nil || l.ResponseBody != nil {
					t.Errorf("logged %s, status %v, body %v; want %s alone", l.ErrorKind, l.ResponseStatus, l.ResponseBody, tt.answer.Error)
				}
			} else if l.ErrorKind != "" || l.ResponseStatus == nil || *l.ResponseStatus != tt.answer.Status || l.ResponseBody == nil {
				t.Errorf("logged %q, status %v; want status %d and its body", l.ErrorKind, l.ResponseStatus, tt.answer.Status)
			}
		})
	}
}

// The log row is the owner's whose rendering was sent (M8 P2c spec §2.10 step 6, re-106 I1): another admin who takes
// the webhook over while the request is in flight gets neither the rendering nor its row, as the log's transaction
// reads the webhook no more: the row is bob's.
func TestTheLogRowIsTheOwnersTheAttemptRenderedFor(t *testing.T) {
	c := newCourier()
	c.inPost = func() { c.hook.OwnerID = alice }
	if _, err := run(t, c, attempt(1, 6)); err != nil {
		t.Fatal(err)
	}
	if len(c.logs) != 1 || c.logs[0].OwnerID != bob {
		t.Fatalf("logged %+v; want one row, bob's", c.logs)
	}
	wantPhases(t, c, slices.Concat(recheck, rendering, []string{"post", "begin write", "log bob", "clear hook", "end write"})...)
}

// What the receiver answers is logged within the columns' checks (re-106 I3): its body's NULs and invalid UTF-8 as
// U+FFFD, its status of 999 as it came; so a 200 with NULs in its body succeeds once, and a 999 fails as any non-2xx
// does, each with its row.
func TestAReceiversAnswerIsLoggedWithinTheColumns(t *testing.T) {
	for _, tt := range []struct {
		name    string
		answer  app.Answer
		outcome app.Outcome
		body    string
	}{
		{"a 200 with NULs", app.Answer{Status: 200, Body: []byte("ok\x00\xff\x00")}, app.Ended, "ok���"},
		{"a 999", app.Answer{Status: 999, Body: []byte("\x00")}, app.Retry, "�"},
	} {
		c := newCourier()
		c.answer = tt.answer
		outcome, _ := run(t, c, attempt(1, 6))
		if outcome != tt.outcome || len(c.logs) != 1 {
			t.Fatalf("%s: %v, logged %d; want %v and one row", tt.name, outcome, len(c.logs), tt.outcome)
		}
		l := c.logs[0]
		if *l.ResponseStatus != tt.answer.Status || *l.ResponseBody != tt.body || !utf8.ValidString(*l.ResponseBody) || strings.Contains(*l.ResponseBody, "\x00") {
			t.Errorf("%s: logged %d %q; want %d %q", tt.name, *l.ResponseStatus, *l.ResponseBody, tt.answer.Status, tt.body)
		}
	}
}
