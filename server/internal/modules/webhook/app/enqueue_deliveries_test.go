package app_test

import (
	"context"
	"errors"
	"fmt"
	"reflect"
	"slices"
	"testing"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// hooksRead is the subscriber's ActiveHooks: the webhooks on of each workspace, each read logged with its context;
// err answers every read.
type hooksRead struct {
	on    map[uuid.UUID][]domain.Webhook
	reads []uuid.UUID
	ctxs  []context.Context
	err   error
}

func (h *hooksRead) ActiveHooks(ctx context.Context, workspace uuid.UUID) ([]domain.Webhook, error) {
	h.reads, h.ctxs = append(h.reads, workspace), append(h.ctxs, ctx)
	return h.on[workspace], h.err
}

// enqueued is the subscriber's Deliveries: each Enqueue's deliveries and context; err answers every call.
type enqueued struct {
	calls [][]app.Delivery
	ctxs  []context.Context
	err   error
}

func (q *enqueued) Enqueue(ctx context.Context, deliveries []app.Delivery) error {
	q.calls, q.ctxs = append(q.calls, slices.Clone(deliveries)), append(q.ctxs, ctx)
	return q.err
}

// ids stands in for newID: 0193e4c2-7a00-7000-8000-000000000001, …0002, … in turn.
func ids() func() uuid.UUID {
	n := 0
	return func() uuid.UUID {
		n++
		return id(n)
	}
}

func id(n int) uuid.UUID { return uuid.MustParse(fmt.Sprintf("0193e4c2-7a00-7000-8000-%012d", n)) }

// Another workspace, the work items, the comment and a project of the subscriber's tests; text is a change's value.
var (
	globex                     = uuid.NewV7()
	item, other, note, project = uuid.NewV7(), uuid.NewV7(), uuid.NewV7(), uuid.NewV7()
)

func text(s string) *string { return &s }

// event is an internal event of type typ about the entity kind id, as alice's write in the workspace published it
// at moment.
func event(workspace uuid.UUID, typ, kind string, id uuid.UUID, changes ...shared.Change) shared.Event {
	return shared.Event{ID: uuid.NewV7(), Type: typ, OccurredAt: moment, WorkspaceID: workspace, ProjectID: project, ActorID: &alice,
		Entity: shared.EntityRef{Kind: kind, ID: id}, Changes: changes}
}

// renamed is a work item's renaming in the workspace; sorted, its sorting alone, which delivers nothing (M8 P2a spec
// §2.2 rule 5).
func renamed(workspace, issue uuid.UUID) shared.Event {
	return event(workspace, "issue.updated", "issue", issue, shared.Change{Field: "name", Old: text("Old"), New: text("New")})
}

func sorted(workspace, issue uuid.UUID) shared.Event {
	return event(workspace, "issue.updated", "issue", issue, shared.Change{Field: "sort_order", Old: text("1"), New: text("2")})
}

// takes is a webhook of the workspace that is on and takes the kinds named.
func takes(workspace uuid.UUID, kinds ...domain.Kind) domain.Webhook {
	w := domain.Webhook{ID: uuid.NewV7(), WorkspaceID: workspace, Active: true}
	for _, k := range kinds {
		switch k {
		case domain.KindProject:
			w.Project = true
		case domain.KindIssue:
			w.Issue = true
		case domain.KindCycle:
			w.Cycle = true
		case domain.KindModule:
			w.Module = true
		case domain.KindIssueComment:
			w.IssueComment = true
		}
	}
	return w
}

// handle runs the subscriber, on or off as given, over hooks and q, of the events of one publication, in ctx.
func handle(ctx context.Context, hooks *hooksRead, q *enqueued, on bool, events ...shared.Event) error {
	return app.NewEnqueueDeliveries(hooks, q, on, ids()).HandleAll(ctx, events)
}

// The subscriber is webhook_enqueue_deliveries, takes a publication's events at once, and takes the 30 internal types
// the catalog maps (M8 design 6.2, M8 P2c spec §2.8).
func TestTheSubscriberOfTheDeliveriesTakesThePublicationsOfTheCatalogsTypes(t *testing.T) {
	s := app.NewEnqueueDeliveries(&hooksRead{}, &enqueued{}, true, ids())
	if s.Name != "webhook_enqueue_deliveries" || s.Handle != nil || s.HandleAll == nil || !slices.Equal(s.Types, domain.InternalTypes()) ||
		len(s.Types) != 30 {
		t.Fatalf("subscriber %s, Handle %t, HandleAll %t, %d types %q; want webhook_enqueue_deliveries taking the catalog's 30 at once",
			s.Name, s.Handle != nil, s.HandleAll != nil, len(s.Types), s.Types)
	}
}

// One publication's events are mapped to their external events, then the workspace's webhooks that are on are read
// once, in the publishing transaction (its context), whatever the number of events; each external event goes to each
// of them that takes its kind, a delivery each, in the external events' order, then the webhooks' as read: its own id,
// new, after the external events' ids; one Enqueue of them all, in the same context (M8 design 3.3, M8 P2c spec §2.8).
func TestAPublicationsDeliveriesAreEnqueuedAtOnceAfterOneRead(t *testing.T) {
	ctx := t.Context()
	issues, all, projects := takes(acme, domain.KindIssue), takes(acme, domain.KindProject, domain.KindIssue, domain.KindCycle, domain.KindModule,
		domain.KindIssueComment), takes(acme, domain.KindProject)
	hooks, q := &hooksRead{on: map[uuid.UUID][]domain.Webhook{acme: {issues, all, projects}}}, &enqueued{}
	events := []shared.Event{
		event(acme, "issue.created", "issue", item), renamed(acme, item), sorted(acme, other),
		event(acme, "issue.comment_created", "issue_comment", note, shared.Change{Field: "comment_html", New: text("<p>hi</p>")},
			shared.Change{Field: "issue", NewID: &item}),
		event(acme, "project.updated", "project", project, shared.Change{Field: "name", Old: text("Web"), New: text("Site")}),
		renamed(acme, other),
	}
	if err := handle(ctx, hooks, q, true, events...); err != nil {
		t.Fatalf("HandleAll = %v", err)
	}
	if !slices.Equal(hooks.reads, []uuid.UUID{acme}) || hooks.ctxs[0] != ctx {
		t.Fatalf("reads of the webhooks on: %v; want acme's once, in the publication's context", hooks.reads)
	}
	externals, err := domain.Externals(events, ids())
	if err != nil || len(externals) != 5 {
		t.Fatalf("Externals = %d, %v; want five: issue.created, issue.updated, issue_comment.created, project.updated, issue.updated",
			len(externals), err)
	}
	n := len(externals)
	delivery := func(x domain.External, w domain.Webhook) app.Delivery {
		n++
		return app.Delivery{ID: id(n), WebhookID: w.ID, Event: x}
	}
	want := []app.Delivery{
		delivery(externals[0], issues), delivery(externals[0], all), delivery(externals[1], issues), delivery(externals[1], all),
		delivery(externals[2], all), delivery(externals[3], all), delivery(externals[3], projects), delivery(externals[4], issues),
		delivery(externals[4], all),
	}
	if len(q.calls) != 1 || q.ctxs[0] != ctx || !reflect.DeepEqual(q.calls[0], want) {
		t.Fatalf("Enqueue calls %d, deliveries\n%+v\nwant one, in the publication's context, of\n%+v", len(q.calls), q.calls, want)
	}
}

// A publication of two workspaces reads each one's webhooks once, in the order they come, and enqueues them all at
// once: the read is per workspace, never per event.
func TestEachWorkspaceOfAPublicationIsReadOnce(t *testing.T) {
	acmes, globexes := takes(acme, domain.KindIssue), takes(globex, domain.KindIssue)
	hooks, q := &hooksRead{on: map[uuid.UUID][]domain.Webhook{acme: {acmes}, globex: {globexes}}}, &enqueued{}
	if err := handle(t.Context(), hooks, q, true, renamed(globex, other), renamed(acme, item), renamed(globex, uuid.NewV7()),
		renamed(acme, uuid.NewV7())); err != nil {
		t.Fatalf("HandleAll = %v", err)
	}
	if !slices.Equal(hooks.reads, []uuid.UUID{globex, acme}) {
		t.Fatalf("reads %v; want globex's, then acme's, once each", hooks.reads)
	}
	if len(q.calls) != 1 || len(q.calls[0]) != 4 {
		t.Fatalf("Enqueue calls %+v; want one of four deliveries", q.calls)
	}
	for i, d := range q.calls[0] {
		if want := []domain.Webhook{globexes, acmes}[i%2]; d.WebhookID != want.ID || d.Event.WorkspaceID != want.WorkspaceID {
			t.Errorf("delivery %d to %s of %s; want to its workspace's webhook %s", i, d.WebhookID, d.Event.WorkspaceID, want.ID)
		}
	}
}

// Nothing to deliver reads nothing: a publication whose events the rules leave no change of, a sorting and a mention
// alone, is no external event, and no webhook is read (M8 design 3.3: "no external type or no change to deliver, it
// does nothing").
func TestNoExternalEventReadsNothing(t *testing.T) {
	hooks, q := &hooksRead{on: map[uuid.UUID][]domain.Webhook{acme: {takes(acme, domain.KindIssue, domain.KindIssueComment)}}}, &enqueued{}
	mentioned := event(acme, "issue.comment_updated", "issue_comment", note, shared.Change{Field: "mention", NewID: &bob},
		shared.Change{Field: "issue", NewID: &item})
	if err := handle(t.Context(), hooks, q, true, sorted(acme, item), sorted(acme, other), mentioned); err != nil {
		t.Fatalf("HandleAll = %v", err)
	}
	if len(hooks.reads) != 0 || len(q.calls) != 0 {
		t.Fatalf("reads %v, Enqueue calls %d; want none of either", hooks.reads, len(q.calls))
	}
}

// A workspace without a webhook on, or none taking the events' kind, is the one read, and nothing is enqueued.
func TestNoWebhookTakingThemEnqueuesNothingAfterTheOneRead(t *testing.T) {
	for name, on := range map[string][]domain.Webhook{"none on": nil, "none taking work items": {takes(acme, domain.KindProject,
		domain.KindCycle, domain.KindModule, domain.KindIssueComment)}} {
		t.Run(name, func(t *testing.T) {
			hooks, q := &hooksRead{on: map[uuid.UUID][]domain.Webhook{acme: on}}, &enqueued{}
			if err := handle(t.Context(), hooks, q, true, renamed(acme, item), renamed(acme, other)); err != nil {
				t.Fatalf("HandleAll = %v", err)
			}
			if !slices.Equal(hooks.reads, []uuid.UUID{acme}) || len(q.calls) != 0 {
				t.Fatalf("reads %v, Enqueue calls %d; want acme's once and none", hooks.reads, len(q.calls))
			}
		})
	}
}

// With the master switch off (webhook.delivery_enabled), the subscriber does nothing: no event is mapped, no webhook
// read, nothing enqueued (M8 design 3.3).
func TestTheSwitchOffEnqueuesNothing(t *testing.T) {
	hooks, q := &hooksRead{on: map[uuid.UUID][]domain.Webhook{acme: {takes(acme, domain.KindIssue)}}}, &enqueued{}
	if err := handle(t.Context(), hooks, q, false, event(acme, "issue.created", "issue", item), renamed(acme, item)); err != nil {
		t.Fatalf("HandleAll = %v", err)
	}
	if len(hooks.reads) != 0 || len(q.calls) != 0 {
		t.Fatalf("reads %v, Enqueue calls %d; want none of either", hooks.reads, len(q.calls))
	}
}

// An error fails the write, which its transaction rolls back with what it enqueued (M8 design 3.3): an event the
// catalog cannot read, a field without a rule, before any read; the read's, before any enqueue; the enqueue's.
func TestAnErrorIsTheWrites(t *testing.T) {
	failure := errors.New("failed")
	unruled := event(acme, "issue.updated", "issue", item, shared.Change{Field: "estimate", Old: text("1"), New: text("2")})
	for _, tt := range []struct {
		name         string
		event        shared.Event
		read, insert error
		reads, calls int
		want         func(error) bool
	}{
		{"a field without a rule", unruled, nil, nil, 0, 0, func(err error) bool { return err != nil && !errors.Is(err, failure) }},
		{"the read's", renamed(acme, item), failure, nil, 1, 0, func(err error) bool { return errors.Is(err, failure) }},
		{"the enqueue's", renamed(acme, item), nil, failure, 1, 1, func(err error) bool { return errors.Is(err, failure) }},
	} {
		t.Run(tt.name, func(t *testing.T) {
			hooks, q := &hooksRead{on: map[uuid.UUID][]domain.Webhook{acme: {takes(acme, domain.KindIssue)}}, err: tt.read}, &enqueued{err: tt.insert}
			err := handle(t.Context(), hooks, q, true, tt.event)
			if !tt.want(err) || len(hooks.reads) != tt.reads || len(q.calls) != tt.calls {
				t.Fatalf("HandleAll = %v after %d reads, %d Enqueue calls; want %d, %d and the error", err, len(hooks.reads), len(q.calls),
					tt.reads, tt.calls)
			}
		})
	}
}
