package domain_test

import (
	"maps"
	"reflect"
	"slices"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

var (
	owner   = uuid.MustParse("019a0000-0000-7000-8000-00000000000a")
	another = uuid.MustParse("019a0000-0000-7000-8000-00000000000b")
	created = time.Date(2026, 1, 2, 3, 4, 5, 0, time.UTC)
	failing = time.Date(2026, 1, 2, 9, 4, 5, 0, time.UTC)
	changed = time.Date(2026, 1, 3, 3, 4, 5, 0, time.UTC)
	keyOld  = [16]byte{1, 2, 3}
	keyNew  = [16]byte{4, 5, 6}
)

// aWebhook is a webhook its owner created and last changed: on, two of its five kinds on, two failures, the first at failing.
func aWebhook() domain.Webhook {
	by := owner
	return domain.Webhook{
		ID: uuid.MustParse("019a0000-0000-7000-8000-000000000001"), WorkspaceID: uuid.MustParse("019a0000-0000-7000-8000-000000000002"),
		URL: "https://example.com/hook", OwnerID: owner, Project: true, Issue: false, Cycle: true, Module: false, IssueComment: false,
		Active: true, ConsecutiveFailures: 2, FailingSince: &failing, SecretKeyID: keyOld,
		CreatedAt: created, UpdatedAt: created, CreatedByID: &by, UpdatedByID: &by,
	}
}

// off is w turned off for reason, with failures.
func off(w domain.Webhook, reason domain.DisabledReason, failures int) domain.Webhook {
	w.Active, w.DisabledReason, w.ConsecutiveFailures = false, reason, failures
	return w
}

// changedBy is want as by changed it at changed: by its owner from now on, its last change by and at.
func changedBy(want domain.Webhook, by uuid.UUID) domain.Webhook {
	want.OwnerID, want.UpdatedAt, want.UpdatedByID = by, changed, &by
	return want
}

func ptr[T any](v T) *T { return &v }

// Each field of a change, changed by the owner, stays his webhook; changed by another admin, becomes
// that admin's (M8 design 3.6, M8 P2b spec §2.6, R5); given as it is, changes nothing and takes nothing
// over, nor does an empty change: the same webhook back and false.
func TestApplyTakesOverOnARealChangeOnly(t *testing.T) {
	base := aWebhook()
	for _, tt := range []struct {
		name       string
		patch      domain.Patch
		same       domain.Patch
		changeWant func(domain.Webhook) domain.Webhook
	}{
		{"url", domain.Patch{URL: ptr("https://example.org/hook")}, domain.Patch{URL: ptr(base.URL)},
			func(w domain.Webhook) domain.Webhook { w.URL = "https://example.org/hook"; return w }},
		{"project", domain.Patch{Project: ptr(false)}, domain.Patch{Project: ptr(true)},
			func(w domain.Webhook) domain.Webhook { w.Project = false; return w }},
		{"issue", domain.Patch{Issue: ptr(true)}, domain.Patch{Issue: ptr(false)},
			func(w domain.Webhook) domain.Webhook { w.Issue = true; return w }},
		{"cycle", domain.Patch{Cycle: ptr(false)}, domain.Patch{Cycle: ptr(true)},
			func(w domain.Webhook) domain.Webhook { w.Cycle = false; return w }},
		{"module", domain.Patch{Module: ptr(true)}, domain.Patch{Module: ptr(false)},
			func(w domain.Webhook) domain.Webhook { w.Module = true; return w }},
		{"issue_comment", domain.Patch{IssueComment: ptr(true)}, domain.Patch{IssueComment: ptr(false)},
			func(w domain.Webhook) domain.Webhook { w.IssueComment = true; return w }},
		{"is_active", domain.Patch{Active: ptr(false)}, domain.Patch{Active: ptr(true)},
			func(w domain.Webhook) domain.Webhook { w.Active = false; return w }},
	} {
		t.Run(tt.name, func(t *testing.T) {
			for _, by := range []uuid.UUID{owner, another} {
				got, ok := base.Apply(tt.patch, by, changed)
				if want := changedBy(tt.changeWant(base), by); !ok || !reflect.DeepEqual(got, want) {
					t.Errorf("%s changed by %v: Apply = %+v, %v; want %+v, true", tt.name, by, got, ok, want)
				}
				if got, ok := base.Apply(tt.same, by, changed); ok || got != base {
					t.Errorf("%s given as it is by %v: Apply = %+v, %v; want the webhook as it was, false", tt.name, by, got, ok)
				}
			}
		})
	}
	all := domain.Patch{URL: ptr(base.URL), Project: ptr(true), Issue: ptr(false), Cycle: ptr(true), Module: ptr(false),
		IssueComment: ptr(false), Active: ptr(true)}
	for _, p := range []domain.Patch{{}, all} {
		if got, ok := base.Apply(p, another, changed); ok || got != base {
			t.Errorf("Apply(%+v) by another admin = %+v, %v; want the webhook as it was, false", p, got, ok)
		}
	}
}

// Turning a webhook on clears its failures, the moment of the first (M8 P2d spec §2.3) and the
// reason it was off, whatever the reason; turning it off leaves no reason and keeps its failures (M8 design 3.6,
// M8 P2b spec R6).
func TestApplyTurnsAWebhookOnAndOff(t *testing.T) {
	for _, reason := range []domain.DisabledReason{"", domain.DisabledFailures, domain.DisabledOwnerNotAdmin, domain.DisabledSecretUnavailable} {
		was := off(aWebhook(), reason, 10)
		got, ok := was.Apply(domain.Patch{Active: ptr(true)}, owner, changed)
		want := changedBy(aWebhook(), owner)
		want.ConsecutiveFailures, want.FailingSince = 0, nil
		if !ok || !reflect.DeepEqual(got, want) {
			t.Errorf("turned on when off for %q: Apply = %+v, %v; want %+v, true", reason, got, ok, want)
		}
	}
	got, ok := aWebhook().Apply(domain.Patch{Active: ptr(false)}, owner, changed)
	if want := changedBy(off(aWebhook(), "", 2), owner); !ok || !reflect.DeepEqual(got, want) {
		t.Errorf("turned off: Apply = %+v, %v; want %+v, true", got, ok, want)
	}
}

// Another admin who changes a webhook that is off because its owner is no admin takes it over and
// leaves it off for that reason: the reason is why it was turned off, cleared only by turning it on
// (M8 P2b spec §2.6). So does a new secret.
func TestATakeoverLeavesTheReasonItWasOff(t *testing.T) {
	was := off(aWebhook(), domain.DisabledOwnerNotAdmin, 0)
	got, ok := was.Apply(domain.Patch{Module: ptr(true)}, another, changed)
	want := changedBy(was, another)
	want.Module = true
	if !ok || !reflect.DeepEqual(got, want) {
		t.Errorf("Apply = %+v, %v; want %+v, true", got, ok, want)
	}
	got = was.Regenerated(keyNew, another, changed)
	want = changedBy(was, another)
	want.SecretKeyID = keyNew
	if !reflect.DeepEqual(got, want) {
		t.Errorf("Regenerated = %+v; want %+v", got, want)
	}
}

// A new secret takes the webhook over and holds the new key id; it turns back on a webhook that was off
// for its secret, clearing the reason, the failures and the moment of the first (M8 P2d spec §2.3), and
// leaves on or off any other (M8 design 3.4, M8 P2b spec §2.6, R6).
func TestRegeneratedTurnsOnOnlyAWebhookOffForItsSecret(t *testing.T) {
	for _, tt := range []struct {
		name     string
		was, now domain.Webhook
	}{
		{"on", aWebhook(), aWebhook()},
		{"turned off", off(aWebhook(), "", 2), off(aWebhook(), "", 2)},
		{"off for failures", off(aWebhook(), domain.DisabledFailures, 10), off(aWebhook(), domain.DisabledFailures, 10)},
		{"off for its owner", off(aWebhook(), domain.DisabledOwnerNotAdmin, 0), off(aWebhook(), domain.DisabledOwnerNotAdmin, 0)},
		{"off for its secret", off(aWebhook(), domain.DisabledSecretUnavailable, 3), func() domain.Webhook {
			w := aWebhook()
			w.ConsecutiveFailures, w.FailingSince = 0, nil
			return w
		}()},
	} {
		t.Run(tt.name, func(t *testing.T) {
			for _, by := range []uuid.UUID{owner, another} {
				want := changedBy(tt.now, by)
				want.SecretKeyID = keyNew
				if got := tt.was.Regenerated(keyNew, by, changed); !reflect.DeepEqual(got, want) {
					t.Errorf("by %v: Regenerated = %+v; want %+v", by, got, want)
				}
			}
		})
	}
}

// The secret is available while the webhook's key id is the sealer's (M8 design 3.4).
func TestSecretAvailableComparesTheKeyID(t *testing.T) {
	w := aWebhook()
	if !w.SecretAvailable(keyOld) || w.SecretAvailable(keyNew) {
		t.Errorf("SecretAvailable(its key id) = %v, SecretAvailable(another) = %v; want true, false",
			w.SecretAvailable(keyOld), w.SecretAvailable(keyNew))
	}
}

// A webhook takes the events of each kind whose switch is on (M8 design 3.1, M8 P2c spec §2.5): each switch alone takes
// one kind, and each kind of the catalog's events is taken by one switch, so an event of a new kind is not delivered to
// no one; a test delivery's type is of no kind, which no switch takes. The switches are Webhook's bools but Active.
func TestSubscribesReadsTheKindsSwitch(t *testing.T) {
	takenBy := map[domain.Kind][]string{}
	for _, typ := range domain.ExternalTypes() {
		takenBy[domain.KindOf(typ)] = nil
	}
	kinds := slices.Sorted(maps.Keys(takenBy))
	for _, field := range reflect.VisibleFields(reflect.TypeFor[domain.Webhook]()) {
		if field.Type.Kind() != reflect.Bool || field.Name == "Active" {
			continue
		}
		var w domain.Webhook
		reflect.ValueOf(&w).Elem().FieldByIndex(field.Index).SetBool(true)
		takes := slices.DeleteFunc(slices.Clone(kinds), func(k domain.Kind) bool { return !w.Subscribes(k) })
		if len(takes) != 1 || strings.ReplaceAll(string(takes[0]), "_", "") != strings.ToLower(field.Name) {
			t.Errorf("a webhook taking %s alone takes the kinds %q; want its own alone", field.Name, takes)
		}
		for _, kind := range takes {
			takenBy[kind] = append(takenBy[kind], field.Name)
		}
		if w.Subscribes(domain.KindOf(domain.TypePing)) {
			t.Errorf("a webhook taking %s alone: Subscribes(the test delivery's kind) = true, want false", field.Name)
		}
	}
	for _, kind := range kinds {
		if len(takenBy[kind]) != 1 {
			t.Errorf("the events of the kind %q are taken by the switches %q; want one", kind, takenBy[kind])
		}
	}
}

// A test delivery while the instance's deliveries are off, and a creation in a workspace at its limit of
// webhooks, are conflicts with codes of their own (M8 design 3.3, M8 P2c spec §2.5, R23).
func TestTheDeliveryAndTheLimitRefusalsAreConflicts(t *testing.T) {
	for err, code := range map[*shared.Error]string{domain.ErrDeliveryDisabled: "webhook.delivery_disabled", domain.ErrLimitReached: "webhook.limit_reached"} {
		t.Run(code, func(t *testing.T) {
			if err.Kind != shared.KindConflict || err.Code != code || err.Detail == "" {
				t.Errorf("%+v, want a conflict with its words", err)
			}
		})
	}
}
