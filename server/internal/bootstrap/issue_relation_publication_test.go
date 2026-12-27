package bootstrap

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"reflect"
	"slices"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/open-nerve/NerveProject/server/internal/modules/notification"
	notificationriver "github.com/open-nerve/NerveProject/server/internal/modules/notification/adapter/river"
	"github.com/open-nerve/NerveProject/server/internal/platform/clock"
	"github.com/open-nerve/NerveProject/server/internal/platform/jobs"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// relationProbe takes the issue.relation_added events of a publication at once on an issue route's dispatcher (M8 P2a
// spec 2.9), as a batch subscriber does: in the request's transaction, where it reads each one's relation, which must be
// as the request left it — there, made at the event's moment by its actor; keeps each batch; and answers fail, which a
// test sets to make the request fail.
type relationProbe struct {
	t       *testing.T
	pool    *pgxpool.Pool
	batches [][]shared.Event
	fail    error
}

func (p *relationProbe) subscriber() shared.EventSubscriber {
	return shared.EventSubscriber{Name: "relation probe", Types: []string{"issue.relation_added"}, HandleAll: func(ctx context.Context, events []shared.Event) error {
		if _, ok := postgres.Tx(ctx); !ok {
			p.t.Errorf("%d issue.relation_added published outside the request's transaction", len(events))
		}
		for _, e := range events {
			var at time.Time
			var by uuid.UUID
			row := postgres.DB(ctx, p.pool).QueryRow(ctx, "SELECT created_at, created_by_id FROM issue_relations WHERE id = $1 AND deleted_at IS NULL", e.Entity.ID)
			if err := row.Scan(&at, &by); err != nil {
				return fmt.Errorf("relation %s in the transaction: %w", e.Entity.ID, err)
			}
			if !at.Equal(e.OccurredAt) || e.ActorID == nil || by != *e.ActorID {
				p.t.Errorf("%s of %s at %s by %v; read in the transaction, made at %s by %s: want this request's", e.Type, e.Entity.ID, e.OccurredAt,
					e.ActorID, at, by)
			}
		}
		p.batches = append(p.batches, events)
		return p.fail
	}}
}

// relationFanouts are the arguments of the notification.fanout jobs of the events of the relations, in the order they
// were enqueued.
func relationFanouts(t *testing.T, pool *pgxpool.Pool, relations []answeredRelation) []notificationriver.FanoutArgs {
	t.Helper()
	ids := make([]string, len(relations))
	for n, r := range relations {
		ids[n] = r.ID.String()
	}
	rows, err := pool.Query(pgtest.Soon(t), `SELECT args::text FROM river_job WHERE kind = $1 AND args->>'entity_kind' = 'issue_relation'
		AND args->>'entity_id' = ANY($2) ORDER BY id`, notificationriver.FanoutKind, ids)
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	var fanouts []notificationriver.FanoutArgs
	for rows.Next() {
		var raw string
		var args notificationriver.FanoutArgs
		if err := rows.Scan(&raw); err != nil {
			t.Fatal(err)
		}
		if err := json.Unmarshal([]byte(raw), &args); err != nil {
			t.Fatal(err)
		}
		fanouts = append(fanouts, args)
	}
	if err := rows.Err(); err != nil {
		t.Fatal(err)
	}
	return fanouts
}

// One request relating a work item to three others publishes their three issue.relation_added at once, and notification
// enqueues and sends them as it did one at a time (M8 P2a spec 2.2, 2.9, R6): in Web, From assigned to bob, alice
// relates From to T1, T2 and T3 as relates_to through the issue module's route, whose dispatcher hands a batch probe,
// then notification's subscribers, its events. The probe takes one publication of the three, in the request's
// transaction, after the relations are written: in the others' id order, each its relation's, in Acme's Web, by alice at
// one moment, a new id each, its changes as TestRelationEventsComposition has them of one — relation_type, issue From,
// related_issue the other, requested_on From reading relates_to. Notification enqueues three fan-outs, one for each
// event, each that event as it is; once they run, bob, From's assignee, has a notification of From's relates_to each of
// T1, T2 and T3, at the position of requested_on. Before them, a probe's failure fails the request: 500, From related to
// none.
func TestRelatingThreeWorkItemsPublishesThemAtOnce(t *testing.T) {
	t.Parallel()
	w := newIssueWorld(t)
	alice, bob := w.ids["alice"], w.ids["bob"]
	from := w.newWorkItemIn(t, w.web, fmt.Sprintf(`{"name":"From","assignee_ids":[%q]}`, bob))
	var others []uuid.UUID
	for _, name := range []string{"T1", "T2", "T3"} {
		others = append(others, w.newWorkItemIn(t, w.web, fmt.Sprintf(`{"name":%q}`, name)))
	}
	slices.SortFunc(others, uuid.UUID.Compare)
	waitForFanouts(t, w.pool)
	client, err := jobs.NewInserter(w.pool, nil)
	if err != nil {
		t.Fatal(err)
	}
	probe := &relationProbe{t: t, pool: w.pool}
	events, err := newDispatcher(eventTypes(), append([]shared.EventSubscriber{probe.subscriber()},
		notification.Subscribers(notification.Provide(w.pool), jobInserter{client: client})...))
	if err != nil {
		t.Fatal(err)
	}
	route := newIssueRouteWithPublisher(t, w.pool, postgres.NewTxManager(w.pool, 2*time.Second), clock.System{}, events)
	body := relating("relates_to", others...)

	probe.fail = errors.New("a subscriber failed")
	route.answerWithin(t, w.contract, http.MethodPost, relationsOf(from), alice, body, http.StatusInternalServerError)
	if related := queryIDs(t, w.pool, "SELECT id FROM issue_relations WHERE issue_id = $1 OR related_issue_id = $1", from); len(related) != 0 {
		t.Errorf("a refused publication left From's relations %v; want none", related)
	}

	probe.fail, probe.batches = nil, nil
	made := listIn[answeredRelation](t, route.answerWithin(t, w.contract, http.MethodPost, relationsOf(from), alice, body, http.StatusCreated))
	if len(made) != 3 || len(probe.batches) != 1 || len(probe.batches[0]) != 3 {
		t.Fatalf("the request made %d relations, the probe took %d publications %+v; want one of three", len(made), len(probe.batches), probe.batches)
	}
	relatesTo, seen := "relates_to", map[uuid.UUID]bool{}
	for n, e := range probe.batches[0] {
		other := others[n]
		want := shared.Event{ID: e.ID, Type: "issue.relation_added", OccurredAt: probe.batches[0][0].OccurredAt, WorkspaceID: w.acme, ProjectID: w.web,
			ActorID: &alice, Entity: shared.EntityRef{Kind: "issue_relation", ID: made[n].ID}, Changes: []shared.Change{{Field: "relation_type", New: &relatesTo},
				{Field: "issue", NewID: &from}, {Field: "related_issue", NewID: &other}, {Field: "requested_on", New: &relatesTo, NewID: &from}}}
		if e.ID == uuid.Nil() || seen[e.ID] || !reflect.DeepEqual(e, want) {
			t.Errorf("event %d %+v %s\nwant %+v %s", n, e, planningChanges(e.Changes), want, planningChanges(want.Changes))
		}
		seen[e.ID] = true
	}

	fanouts := relationFanouts(t, w.pool, made)
	if len(fanouts) != 3 {
		t.Fatalf("the relations' events enqueued %d fan-outs %+v; want one for each of the three", len(fanouts), fanouts)
	}
	for n, e := range probe.batches[0] {
		changes := make([]notificationriver.FanoutChange, len(e.Changes))
		for k, c := range e.Changes {
			changes[k] = notificationriver.FanoutChange{Field: c.Field, Old: c.Old, New: c.New, OldID: c.OldID, NewID: c.NewID}
		}
		want := notificationriver.FanoutArgs{EventID: e.ID, Type: e.Type, OccurredAt: e.OccurredAt, WorkspaceID: e.WorkspaceID, ProjectID: e.ProjectID,
			ActorID: e.ActorID, EntityKind: e.Entity.Kind, EntityID: e.Entity.ID, Changes: changes}
		got := fanouts[n]
		if got.OccurredAt.Equal(want.OccurredAt) {
			got.OccurredAt = want.OccurredAt
		}
		if !reflect.DeepEqual(got, want) {
			t.Errorf("fan-out %d %+v\nwant its event's %+v", n, got, want)
		}
	}

	waitForFanouts(t, w.pool)
	var notes []notified
	for _, n := range notifiedOf(t, w.pool, from) {
		if n.Field == relatesTo {
			notes = append(notes, n)
		}
	}
	sent := queryIDs(t, w.pool, `SELECT (data->'change'->>'new_id')::uuid FROM notifications WHERE issue_id = $1 AND deleted_at IS NULL
		AND data->'change'->>'field' = 'relates_to' ORDER BY data->'change'->>'new_id'`, from)
	wantNote := notified{Receiver: bob, Sender: "assigned", Seq: 3, Field: relatesTo}
	if len(notes) != 3 || !slices.Equal(sent, others) || notes[0] != wantNote || notes[1] != wantNote || notes[2] != wantNote {
		t.Errorf("From's notifications of relates_to %+v of %v; want bob's of each of %v, at requested_on's position 3", notes, sent, others)
	}
}
