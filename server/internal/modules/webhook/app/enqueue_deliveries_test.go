package app_test

import (
	"context"
	"errors"
	"fmt"
	"reflect"
	"slices"
	"testing"
	"time"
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

// chained is the subscriber's Chains, ChainsAtCommit and Drains: it logs each call in turn, with its context, and keeps
// the rows InsertDeliveries was given, the webhooks StartAtCommit was given, each once, in the order they came, and the
// start its first call registered, the webhooks StartChains was asked to start and its moment, and the chains Enqueue
// was given. StartChains answers a chain, a token of its own, for each webhook asked that is in free, in the order
// asked; insert, register, start and enqueue answer their calls. Any other method of Chains panics.
type chained struct {
	app.Chains
	calls                            []string
	ctxs                             []context.Context
	rows                             []app.PendingDelivery
	set                              []uuid.UUID
	atCommit                         func(context.Context, []uuid.UUID) error
	asked                            []uuid.UUID
	at                               time.Time
	free                             map[uuid.UUID]bool
	enqueued                         []app.Chain
	insert, register, start, enqueue error
}

func (c *chained) StartAtCommit(ctx context.Context, webhookIDs []uuid.UUID, start func(context.Context, []uuid.UUID) error) error {
	c.calls, c.ctxs = append(c.calls, "at commit"), append(c.ctxs, ctx)
	if c.atCommit == nil {
		c.atCommit = start
	}
	for _, id := range webhookIDs {
		if !slices.Contains(c.set, id) {
			c.set = append(c.set, id)
		}
	}
	return c.register
}

// commit runs, in ctx, what the transaction's StartAtCommit registered, over its set, as the transaction's commit
// would (the order of the set is the adapter's, chain_fence_test.go); nothing registered, nothing.
func (c *chained) commit(ctx context.Context) error {
	if c.atCommit == nil {
		return nil
	}
	return c.atCommit(ctx, c.set)
}

func (c *chained) InsertDeliveries(ctx context.Context, ds []app.PendingDelivery) error {
	c.calls, c.ctxs, c.rows = append(c.calls, "insert"), append(c.ctxs, ctx), append(c.rows, ds...)
	return c.insert
}

func (c *chained) StartChains(ctx context.Context, webhookIDs []uuid.UUID, now time.Time) ([]app.Chain, error) {
	c.calls, c.ctxs, c.asked, c.at = append(c.calls, "start"), append(c.ctxs, ctx), slices.Clone(webhookIDs), now
	var out []app.Chain
	for _, id := range webhookIDs {
		if c.free[id] {
			out = append(out, app.Chain{WebhookID: id, WorkspaceID: acme, ChainID: tokenOf(id)})
		}
	}
	return out, c.start
}

func (c *chained) Enqueue(ctx context.Context, chains []app.Chain) error {
	c.calls, c.ctxs, c.enqueued = append(c.calls, "enqueue"), append(c.ctxs, ctx), append(c.enqueued, chains...)
	return c.enqueue
}

// tokenOf is the token StartChains gives the chain of the webhook id: id's bytes reversed.
func tokenOf(id uuid.UUID) uuid.UUID {
	var token uuid.UUID
	for i := range id {
		token[i] = id[len(id)-1-i]
	}
	return token
}

// freeOf is the set of the webhooks without a chain.
func freeOf(hooks ...domain.Webhook) map[uuid.UUID]bool {
	free := map[uuid.UUID]bool{}
	for _, h := range hooks {
		free[h.ID] = true
	}
	return free
}

// due is the runtime clock's moment the subscriber reads, at which its rows are first due (M8 P2d spec R13).
var due = time.Date(2026, 12, 8, 9, 0, 0, 0, time.UTC)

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

// handle runs the subscriber, on or off as given, over hooks and c, of the events of one publication, in ctx, the
// runtime clock at due.
func handle(ctx context.Context, hooks *hooksRead, c *chained, on bool, events ...shared.Event) error {
	return app.NewEnqueueDeliveries(hooks, c, c, c, on, ids(), func() time.Time { return due }).HandleAll(ctx, events)
}

// The subscriber is webhook_enqueue_deliveries, takes a publication's events at once, and takes the internal types the
// catalog maps (M8 design 6.2, M8 P2c spec §2.8).
func TestTheSubscriberOfTheDeliveriesTakesThePublicationsOfTheCatalogsTypes(t *testing.T) {
	s := app.NewEnqueueDeliveries(&hooksRead{}, &chained{}, &chained{}, &chained{}, true, ids(), func() time.Time { return due })
	if s.Name != "webhook_enqueue_deliveries" || s.Handle != nil || s.HandleAll == nil || !slices.Equal(s.Types, domain.InternalTypes()) {
		t.Fatalf("subscriber %s, Handle %t, HandleAll %t, types %q; want webhook_enqueue_deliveries taking the catalog's at once",
			s.Name, s.Handle != nil, s.HandleAll != nil, s.Types)
	}
}

// One publication's events are mapped to their external events, then the workspace's webhooks that are on are read
// once, in the publishing transaction (its context), whatever the number of events; each external event goes to each
// of them that takes its kind, a pending row each, in the external events' order, then the webhooks' as read: its own
// id, new, after the external events' ids, first due at the runtime clock's moment (M8 P2d spec §2.8, R13). In the
// same context: their webhooks, each once, in the order they first came, are added to the transaction's chains to
// start at its commit, and none is started before (R17); then one InsertDeliveries of them all. At the commit, in its context: one StartChains of them, on the runtime clock;
// then one Enqueue of the chains it started, and of no other: all's webhook has a chain already, so it is started and
// enqueued none.
func TestAPublicationsRowsAreInsertedAndTheirChainsStartedAtTheCommit(t *testing.T) {
	ctx := t.Context()
	issues, all, projects := takes(acme, domain.KindIssue), takes(acme, domain.KindProject, domain.KindIssue, domain.KindCycle, domain.KindModule,
		domain.KindIssueComment), takes(acme, domain.KindProject)
	hooks, c := &hooksRead{on: map[uuid.UUID][]domain.Webhook{acme: {issues, all, projects}}}, &chained{free: freeOf(issues, projects)}
	events := []shared.Event{
		event(acme, "issue.created", "issue", item), renamed(acme, item), sorted(acme, other),
		event(acme, "issue.comment_created", "issue_comment", note, shared.Change{Field: "comment_html", New: text("<p>hi</p>")},
			shared.Change{Field: "issue", NewID: &item}),
		event(acme, "project.updated", "project", project, shared.Change{Field: "name", Old: text("Web"), New: text("Site")}),
		renamed(acme, other),
	}
	if err := handle(ctx, hooks, c, true, events...); err != nil {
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
	row := func(x domain.External, w domain.Webhook) app.PendingDelivery {
		n++
		return app.PendingDelivery{ID: id(n), WebhookID: w.ID, Event: x, Due: due}
	}
	want := []app.PendingDelivery{
		row(externals[0], issues), row(externals[0], all), row(externals[1], issues), row(externals[1], all), row(externals[2], all),
		row(externals[3], all), row(externals[3], projects), row(externals[4], issues), row(externals[4], all),
	}
	if !slices.Equal(c.calls, []string{"at commit", "insert"}) || slices.ContainsFunc(c.ctxs, func(got context.Context) bool { return got != ctx }) {
		t.Fatalf("calls %q; want the chains to start at the commit, then insert, in the publication's context", c.calls)
	}
	if !reflect.DeepEqual(c.rows, want) {
		t.Errorf("rows inserted\n%+v\nwant\n%+v", c.rows, want)
	}
	committing := context.WithValue(ctx, committingKey{}, true)
	if err := c.commit(committing); err != nil || !slices.Equal(c.calls, []string{"at commit", "insert", "start", "enqueue"}) ||
		c.ctxs[2] != committing || c.ctxs[3] != committing {
		t.Fatalf("commit = %v, calls %q; want start, then enqueue, in the commit's context", err, c.calls)
	}
	if !slices.Equal(c.asked, []uuid.UUID{issues.ID, all.ID, projects.ID}) || !c.at.Equal(due) {
		t.Errorf("chains started of %v at %s; want issues', all's and projects', each once, at %s", c.asked, c.at, due)
	}
	if want := []app.Chain{{WebhookID: issues.ID, WorkspaceID: acme, ChainID: tokenOf(issues.ID)}, {WebhookID: projects.ID, WorkspaceID: acme,
		ChainID: tokenOf(projects.ID)}}; !slices.Equal(c.enqueued, want) {
		t.Errorf("drains enqueued %+v; want those of the two chains started, %+v", c.enqueued, want)
	}
}

// committingKey marks the context of the commit.
type committingKey struct{}

// Two publications of one transaction add their webhooks to its chains to start, and none is started until the
// commit, when one StartChains runs over them all, each once, then one Enqueue of those it started (M8 P2d spec
// R17).
func TestTwoPublicationsOfATransactionStartTheirChainsOnceAtItsCommit(t *testing.T) {
	ctx := t.Context()
	issues, both, projects := takes(acme, domain.KindIssue), takes(acme, domain.KindIssue, domain.KindProject), takes(acme, domain.KindProject)
	hooks, c := &hooksRead{on: map[uuid.UUID][]domain.Webhook{acme: {issues, both, projects}}}, &chained{free: freeOf(issues, both, projects)}
	if err := handle(ctx, hooks, c, true, renamed(acme, item)); err != nil {
		t.Fatalf("the first publication = %v", err)
	}
	if err := handle(ctx, hooks, c, true, event(acme, "project.updated", "project", project, shared.Change{Field: "name", Old: text("Web"),
		New: text("Site")})); err != nil {
		t.Fatalf("the second publication = %v", err)
	}
	if !slices.Equal(c.calls, []string{"at commit", "insert", "at commit", "insert"}) || c.asked != nil {
		t.Fatalf("calls %q, chains started of %v before the commit; want each publication's chains added and its insert, none started",
			c.calls, c.asked)
	}
	if err := c.commit(ctx); err != nil || !slices.Equal(c.calls[4:], []string{"start", "enqueue"}) ||
		!slices.Equal(c.asked, []uuid.UUID{issues.ID, both.ID, projects.ID}) || len(c.enqueued) != 3 {
		t.Errorf("commit = %v, calls %q, chains started of %v, %d drains; want one start of the three, then their three drains", err,
			c.calls[4:], c.asked, len(c.enqueued))
	}
}

// A publication of two workspaces reads each one's webhooks once, in the order they come, and inserts its rows at
// once: the read is per workspace, never per event; the chains of both workspaces' webhooks are added at once.
func TestEachWorkspaceOfAPublicationIsReadOnce(t *testing.T) {
	acmes, globexes := takes(acme, domain.KindIssue), takes(globex, domain.KindIssue)
	hooks, c := &hooksRead{on: map[uuid.UUID][]domain.Webhook{acme: {acmes}, globex: {globexes}}}, &chained{}
	if err := handle(t.Context(), hooks, c, true, renamed(globex, other), renamed(acme, item), renamed(globex, uuid.NewV7()),
		renamed(acme, uuid.NewV7())); err != nil {
		t.Fatalf("HandleAll = %v", err)
	}
	if !slices.Equal(hooks.reads, []uuid.UUID{globex, acme}) {
		t.Fatalf("reads %v; want globex's, then acme's, once each", hooks.reads)
	}
	if !slices.Equal(c.calls, []string{"at commit", "insert"}) || len(c.rows) != 4 || !slices.Equal(c.set, []uuid.UUID{globexes.ID, acmes.ID}) {
		t.Fatalf("calls %q, %d rows, chains of %v; want globex's and acme's chains added, then one insert of four rows", c.calls, len(c.rows),
			c.set)
	}
	for i, d := range c.rows {
		if want := []domain.Webhook{globexes, acmes}[i%2]; d.WebhookID != want.ID || d.Event.WorkspaceID != want.WorkspaceID {
			t.Errorf("row %d to %s of %s; want to its workspace's webhook %s", i, d.WebhookID, d.Event.WorkspaceID, want.ID)
		}
	}
}

// Nothing to deliver reads nothing: a publication whose events the rules leave no change of, a sorting and a mention
// alone, is no external event, and no webhook is read, no row inserted, no chain started (M8 design 3.3: "no external
// type or no change to deliver, it does nothing").
func TestNoExternalEventReadsNothing(t *testing.T) {
	hooks, c := &hooksRead{on: map[uuid.UUID][]domain.Webhook{acme: {takes(acme, domain.KindIssue, domain.KindIssueComment)}}}, &chained{}
	mentioned := event(acme, "issue.comment_updated", "issue_comment", note, shared.Change{Field: "mention", NewID: &bob},
		shared.Change{Field: "issue", NewID: &item})
	if err := handle(t.Context(), hooks, c, true, sorted(acme, item), sorted(acme, other), mentioned); err != nil {
		t.Fatalf("HandleAll = %v", err)
	}
	if len(hooks.reads) != 0 || len(c.calls) != 0 {
		t.Fatalf("reads %v, calls %q; want none of either", hooks.reads, c.calls)
	}
}

// A workspace without a webhook on, or none taking the events' kind, is the one read, and nothing is inserted or
// started.
func TestNoWebhookTakingThemInsertsNothingAfterTheOneRead(t *testing.T) {
	for name, on := range map[string][]domain.Webhook{"none on": nil, "none taking work items": {takes(acme, domain.KindProject,
		domain.KindCycle, domain.KindModule, domain.KindIssueComment)}} {
		t.Run(name, func(t *testing.T) {
			hooks, c := &hooksRead{on: map[uuid.UUID][]domain.Webhook{acme: on}}, &chained{}
			if err := handle(t.Context(), hooks, c, true, renamed(acme, item), renamed(acme, other)); err != nil {
				t.Fatalf("HandleAll = %v", err)
			}
			if !slices.Equal(hooks.reads, []uuid.UUID{acme}) || len(c.calls) != 0 {
				t.Fatalf("reads %v, calls %q; want acme's once and none", hooks.reads, c.calls)
			}
		})
	}
}

// With the master switch off (webhook.delivery_enabled), the subscriber does nothing: no event is mapped, no webhook
// read, no row inserted, no chain started (M8 design 3.3).
func TestTheSwitchOffInsertsNothing(t *testing.T) {
	hooks, c := &hooksRead{on: map[uuid.UUID][]domain.Webhook{acme: {takes(acme, domain.KindIssue)}}}, &chained{}
	if err := handle(t.Context(), hooks, c, false, event(acme, "issue.created", "issue", item), renamed(acme, item)); err != nil {
		t.Fatalf("HandleAll = %v", err)
	}
	if len(hooks.reads) != 0 || len(c.calls) != 0 {
		t.Fatalf("reads %v, calls %q; want none of either", hooks.reads, c.calls)
	}
}

// An error fails the write, which its transaction rolls back with the rows it inserted and the chains it started (M8
// design 3.3, M8 P2d spec R2): an event the catalog cannot read, a field without a rule, before any read; the read's,
// before any insert; the addition of the chains, before any insert too, so that a publication outside a write
// transaction, which has no commit to start them at, leaves no row that nothing would deliver; the insert's. At the
// commit, the start's, before any drain is enqueued, and the enqueue's, which fail the commit.
func TestAnErrorIsTheWrites(t *testing.T) {
	failure := errors.New("failed")
	unruled := event(acme, "issue.updated", "issue", item, shared.Change{Field: "estimate", Old: text("1"), New: text("2")})
	for _, tt := range []struct {
		name  string
		event shared.Event
		read  error
		c     *chained
		reads int
		calls []string
		want  func(error) bool
	}{
		{"a field without a rule", unruled, nil, &chained{}, 0, nil, func(err error) bool { return err != nil && !errors.Is(err, failure) }},
		{"the read's", renamed(acme, item), failure, &chained{}, 1, nil, func(err error) bool { return errors.Is(err, failure) }},
		{"the insert's", renamed(acme, item), nil, &chained{insert: failure}, 1, []string{"at commit", "insert"}, func(err error) bool { return errors.Is(err, failure) }},
		{"their addition's", renamed(acme, item), nil, &chained{register: failure}, 1, []string{"at commit"},
			func(err error) bool { return errors.Is(err, failure) }},
		{"the start's", renamed(acme, item), nil, &chained{start: failure}, 1, []string{"at commit", "insert", "start"},
			func(err error) bool { return errors.Is(err, failure) }},
		{"the enqueue's", renamed(acme, item), nil, &chained{enqueue: failure}, 1, []string{"at commit", "insert", "start", "enqueue"},
			func(err error) bool { return errors.Is(err, failure) }},
	} {
		t.Run(tt.name, func(t *testing.T) {
			hooks := &hooksRead{on: map[uuid.UUID][]domain.Webhook{acme: {takes(acme, domain.KindIssue)}}, err: tt.read}
			err := handle(t.Context(), hooks, tt.c, true, tt.event)
			if err == nil {
				err = tt.c.commit(t.Context())
			}
			if !tt.want(err) || len(hooks.reads) != tt.reads || !slices.Equal(tt.c.calls, tt.calls) {
				t.Fatalf("HandleAll = %v after %d reads, calls %q; want %d, %q and the error", err, len(hooks.reads), tt.c.calls, tt.reads, tt.calls)
			}
		})
	}
}
