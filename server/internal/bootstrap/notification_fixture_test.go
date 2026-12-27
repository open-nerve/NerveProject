package bootstrap

import (
	"cmp"
	"context"
	"encoding/json"
	"fmt"
	"log/slog"
	"net/http"
	"reflect"
	"slices"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/riverqueue/river"

	"github.com/open-nerve/NerveProject/server/internal/modules/access"
	"github.com/open-nerve/NerveProject/server/internal/modules/issue"
	"github.com/open-nerve/NerveProject/server/internal/modules/notification"
	notificationriver "github.com/open-nerve/NerveProject/server/internal/modules/notification/adapter/river"
	notificationdomain "github.com/open-nerve/NerveProject/server/internal/modules/notification/domain"
	"github.com/open-nerve/NerveProject/server/internal/modules/project"
	"github.com/open-nerve/NerveProject/server/internal/modules/workspace"
	"github.com/open-nerve/NerveProject/server/internal/platform/config"
	"github.com/open-nerve/NerveProject/server/internal/platform/jobs"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
)

// seedNotification writes, directly, one notification of the work item item
// for receiver, nerve's own (an automatic archive's, M7 P1b spec 2.3), in
// the item's workspace and project and with its creator, deleted when and
// as the item is: a live item's notification is live, nerve's writing, with
// no audit account; a deleted item's is deleted at its instant by its
// deleter, deleted_at, updated_at and updated_by_id as the item's, as the
// item's deletion deletes its notifications (spec 2.2, 2.8). The deletion
// and purge guards write the notification module's rows as fixtures.
func seedNotification(t *testing.T, pool *pgxpool.Pool, item, receiver uuid.UUID) {
	t.Helper()
	if tag, err := pool.Exec(pgtest.Soon(t), `INSERT INTO notifications (id, workspace_id, project_id, receiver_id, issue_id, issue_created_by_id, sender, data,
			event_id, change_seq, updated_by_id, created_at, updated_at, deleted_at)
		SELECT $1, workspace_id, project_id, $2, id, created_by_id, 'subscribed',
			jsonb_build_object('issue', jsonb_build_object('id', id, 'name', name, 'sequence_id', sequence_id),
				'change', jsonb_build_object('field', 'archived_at', 'verb', 'updated', 'new_value', 'archive')),
			$3, 0, CASE WHEN deleted_at IS NOT NULL THEN updated_by_id END, coalesce(deleted_at, now()), coalesce(deleted_at, now()), deleted_at
		FROM issues WHERE id = $4`, uuid.NewV7(), receiver, uuid.NewV7(), item); err != nil || tag.RowsAffected() != 1 {
		t.Fatalf("seeding a notification of %s: %d rows, %v; want 1", item, tag.RowsAffected(), err)
	}
}

// seedItemNotification is seedNotification of the project's work item
// named name, which seedIssues writes.
func seedItemNotification(t *testing.T, pool *pgxpool.Pool, project uuid.UUID, name string, receiver uuid.UUID) {
	t.Helper()
	items := queryIDs(t, pool, "SELECT id FROM issues WHERE project_id = $1 AND name = $2", project, name)
	if len(items) != 1 {
		t.Fatalf("the work items %s of %s: %v; want one", name, project, items)
	}
	seedNotification(t, pool, items[0], receiver)
}

// notificationJob is a deleted project's notification.delete_rows job as
// River holds it.
type notificationJob struct {
	ID                         int64
	State                      string
	Attempt, Failures, Snoozes int
}

// notificationDeletionJob reads the one notification.delete_rows job of the
// deleted project, false while there is none: the project's deletion
// moment and deleter its arguments, on the default queue with River's 25
// attempts. A second job fails the test.
func notificationDeletionJob(ctx context.Context, t *testing.T, pool *pgxpool.Pool, project uuid.UUID) (notificationJob, bool) {
	t.Helper()
	var at time.Time
	var by uuid.UUID
	if err := pool.QueryRow(ctx, "SELECT deleted_at,updated_by_id FROM projects WHERE id=$1", project).Scan(&at, &by); err != nil {
		t.Fatal(err)
	}
	rows, err := pool.Query(ctx, `SELECT id,args,state::text,attempt,coalesce(cardinality(errors),0),coalesce((metadata->>'snoozes')::int,0),queue,max_attempts
		FROM river_job WHERE kind=$1 AND args->>'project_id'=$2`, notificationriver.DeleteRowsKind, project.String())
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	var found []notificationJob
	for rows.Next() {
		var job notificationJob
		var raw []byte
		var queue string
		var maxAttempts int
		if err := rows.Scan(&job.ID, &raw, &job.State, &job.Attempt, &job.Failures, &job.Snoozes, &queue, &maxAttempts); err != nil {
			t.Fatal(err)
		}
		var args notificationriver.DeleteRowsArgs
		var fields map[string]any
		if err := json.Unmarshal(raw, &args); err != nil {
			t.Fatal(err)
		}
		if err := json.Unmarshal(raw, &fields); err != nil {
			t.Fatal(err)
		}
		if args.ProjectID != project || !args.At.Equal(at) || args.By != by || len(fields) != 3 || queue != "default" || maxAttempts != 25 {
			t.Fatalf("notification deletion job lost the deletion's context: %s %s/%d; want project %s at %s by %s", raw, queue, maxAttempts, project, at, by)
		}
		found = append(found, job)
	}
	if err := rows.Err(); err != nil {
		t.Fatal(err)
	}
	if len(found) > 1 {
		t.Fatalf("project %s notification deletion jobs=%d want exactly one", project, len(found))
	}
	if len(found) == 0 {
		return notificationJob{}, false
	}
	return found[0], true
}

// waitNotificationDeletion waits for the one notification.delete_rows job
// of the deleted project (notificationDeletionJob) to complete in its first
// attempt without a failure: its snoozes while the project's work items
// were being deleted consumed no attempt.
func waitNotificationDeletion(t *testing.T, pool *pgxpool.Pool, project uuid.UUID) {
	t.Helper()
	requestEventuallyWithin(t, "notification deletion completed", 15*time.Second, func(ctx context.Context) bool {
		job, ok := notificationDeletionJob(ctx, t, pool, project)
		if !ok {
			return false
		}
		if job.Failures != 0 || job.Attempt > 1 || job.State == "cancelled" || job.State == "discarded" {
			t.Fatalf("notification deletion job failed: %+v", job)
		}
		return job.State == "completed"
	})
}

// notificationDeps are the notification module's dependencies over pool as
// newApp builds them, with cfg's job settings: the issue, the project, the
// workspace and the access modules' ports, each from its own Provide,
// converted; cfg's business clock and the transactions of its API.
func notificationDeps(pool *pgxpool.Pool, cfg config.Config) notification.Deps {
	workspaces, projects, issues := workspace.Provide(pool, nil), project.Provide(pool, nil), issue.Provide(pool, nil)
	decider := access.NewDecider(access.DeciderDeps{WorkspaceRoles: workspaces.WorkspaceRolesMany,
		ProjectAccess: accessProjectsMany{projects: projects.ProjectAccessMany}})
	authorizer := access.New(access.Deps{WorkspaceRoles: workspaces.WorkspaceRoles, ProjectAccess: accessProjects{projects: projects.ProjectAccess}})
	readable := access.NewReadableProjects(access.ReadableDeps{WorkspaceRoles: workspaces.WorkspaceRoles,
		Projects: accessMemberProjects{projects: projects.MemberProjectAccess}})
	tx := newTransactions(pool, cfg.Database)
	return notification.Deps{Pool: pool, Issues: notificationIssues{issues.NotificationIssues},
		Projects: notificationProjects{projects: projects.Projects, states: projects.NotificationStates}, Readers: notificationReaders{decider: decider},
		JobTx: tx.jobs, RuntimeNow: time.Now, Logger: slog.New(slog.DiscardHandler),
		Deletions:  newDeletions(tx, cfg.Cleanup),
		Workspaces: workspaceIDs{directory: workspaces.WorkspaceDirectory}, Authorizer: authorizer,
		Readable:  readable,
		IssueRefs: notificationIssueRefs{issues: issues.IssueRefs, projects: projects.Projects},
		Clock:     newClock(cfg), ReadTx: tx.snapshots, Tx: tx.requests}
}

// notificationJobsForTest are the notification module's request workers as
// newApp registers them, for a test that runs its own Runner in place of the
// app's: the writes it publishes enqueue notification.fanout, and its
// deletion events notification.delete_rows too.
func notificationJobsForTest(pool *pgxpool.Pool, cfg config.Config) []jobs.Job {
	return notification.New(notificationDeps(pool, cfg)).Jobs()
}

// waitForFanouts returns once every notification.fanout job inserted so far
// has completed: the writes of a fixture each enqueue the fan-out of their
// notifications (M7 P1b spec 2.9), which locks the work item's row FOR SHARE
// and inserts notifications, its foreign keys locking their workspace's,
// project's and receivers' rows FOR KEY SHARE. A test that then holds such a
// row or the issues table, observes their locks, or reads River's pending
// jobs, waits for them first, so that no pending fan-out queues on what it holds,
// fails at a lock timeout meanwhile or shows among its locks (R10). The
// failure lists the fan-outs not completed. One that holdFanouts holds is left
// out: it does not run until its test lets it.
//
// While fan-outs wait to be fetched it wakes the app's producer itself
// (nudgeFanouts), at most once per River's fetch cooldown. A fan-out done
// still reads running until River's batch completer writes its state, which
// it does every 250 ms.
func waitForFanouts(t *testing.T, pool *pgxpool.Pool) {
	t.Helper()
	deadline := time.Now().Add(15 * time.Second)
	var nudge time.Time // the next
	for {
		var left string
		if err := pool.QueryRow(pgtest.Soon(t), `SELECT coalesce(string_agg(format('%s %s attempt %s errors %s', id, state, attempt, coalesce(to_json(errors)::text, '[]')), E'\n' ORDER BY id), '')
			FROM river_job WHERE kind = $1 AND state <> 'completed' AND scheduled_at < now() + interval '1 hour'`, notificationriver.FanoutKind).Scan(&left); err != nil {
			t.Fatal(err)
		}
		if left == "" {
			return
		}
		if time.Now().After(deadline) {
			t.Fatalf("notification fan-outs not completed within 15s:\n%s", left)
		}
		if !time.Now().Before(nudge) {
			nudgeFanouts(t, pool)
			nudge = time.Now().Add(river.FetchCooldownDefault)
		}
		time.Sleep(10 * time.Millisecond)
	}
}

// nudgeFanouts wakes the app's producer for each queue an available fan-out
// is on: a River client sends a queue's insert notification at most once per
// FetchCooldown (100 ms), so a fan-out inserted within 100 ms of another job
// of its queue sends none and waits for the producer's poll
// (FetchPollInterval, 1 s), half a second on average (P1b T10's
// measurement); a job made due by an update sends none at all. The nudge
// copies River v0.47's internals: the channel "<current schema>.river_insert"
// (riverpgxv5's PGNotifyMany and Listener; the app sets no schema) and the
// payload {"queue": …} the producer decodes. Should River change them, the
// nudge wakes nothing and the fan-outs wait for the poll: slower, no
// different.
func nudgeFanouts(t *testing.T, pool *pgxpool.Pool) {
	t.Helper()
	if _, err := pool.Exec(pgtest.Soon(t), `SELECT pg_notify(current_schema() || '.river_insert', json_build_object('queue', queue)::text)
		FROM (SELECT DISTINCT queue FROM river_job WHERE kind = $1 AND state = 'available') AS waiting`, notificationriver.FanoutKind); err != nil {
		t.Fatal(err)
	}
}

// newHeldFanoutWorld is newIssueWorldWith, configure's, whose fan-outs wait
// until the test releases them (holdFanouts): when each runs, against what
// the test holds, changes or deletes, is the test's to set. The hold is put
// in place before the app starts, so that the app's cleanup stops its
// workers before the hold's cleanup removes it.
func newHeldFanoutWorld(t *testing.T, configure func(*config.Config)) issueWorld {
	t.Helper()
	dbURL := pgtest.NewDatabase(t)
	pool := openPool(t, dbURL)
	holdFanouts(t, pool)
	return newIssueWorldOn(t, dbURL, pool, configure)
}

// holdFanouts has every notification.fanout job inserted into pool's
// database wait until releaseFanouts lets it run: a trigger schedules it a
// day ahead as it is inserted, and River's producer fetches only the jobs
// that are due. The job is otherwise the app's own, which its subscriber
// inserts in the write's transaction, its arguments untouched (M7 P1b spec
// 2.9).
func holdFanouts(t *testing.T, pool *pgxpool.Pool) {
	t.Helper()
	for _, sql := range []string{
		`CREATE SCHEMA fanout_hold`,
		`CREATE FUNCTION fanout_hold.later() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN NEW.scheduled_at = clock_timestamp() + interval '1 day'; RETURN NEW; END $$`,
		fmt.Sprintf(`CREATE TRIGGER hold_fanouts BEFORE INSERT ON river_job FOR EACH ROW WHEN (NEW.kind = '%s') EXECUTE FUNCTION fanout_hold.later()`,
			notificationriver.FanoutKind),
	} {
		if _, err := pool.Exec(pgtest.Soon(t), sql); err != nil {
			t.Fatal(err)
		}
	}
	t.Cleanup(func() {
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		if _, err := pool.Exec(ctx, `DROP TRIGGER hold_fanouts ON river_job; DROP SCHEMA fanout_hold CASCADE`); err != nil {
			t.Error(err)
		}
	})
}

// releaseFanouts lets every fan-out held so far run (holdFanouts), wakes
// the app's producer to fetch them (nudgeFanouts), and answers how many it
// released. A retry River scheduled is not held, and is left to its time.
func releaseFanouts(t *testing.T, pool *pgxpool.Pool) int {
	t.Helper()
	tag, err := pool.Exec(pgtest.Soon(t), `UPDATE river_job SET scheduled_at = clock_timestamp()
		WHERE kind = $1 AND state = 'available' AND scheduled_at > clock_timestamp() + interval '1 hour'`, notificationriver.FanoutKind)
	if err != nil {
		t.Fatal(err)
	}
	nudgeFanouts(t, pool)
	return int(tag.RowsAffected())
}

// unstampedNotifications counts the notifications of the deleted work items
// not deleted at their work item's deleted_at by its deleter, and all of
// them.
func unstampedNotifications(t *testing.T, pool *pgxpool.Pool, items ...uuid.UUID) (bad, all int) {
	t.Helper()
	if err := pool.QueryRow(pgtest.Soon(t), `SELECT count(*) FILTER (WHERE i.deleted_at IS NULL OR n.deleted_at IS DISTINCT FROM i.deleted_at OR n.updated_at IS DISTINCT FROM i.deleted_at
			OR n.updated_by_id IS DISTINCT FROM i.updated_by_id), count(*)
		FROM notifications n JOIN issues i ON i.id = n.issue_id WHERE n.issue_id = ANY ($1)`, items).Scan(&bad, &all); err != nil {
		t.Fatal(err)
	}
	return bad, all
}

// sentNotification is a notification as the table holds it, its id aside: its receiver, sender, position and snapshot,
// and the columns every notification of one fan-out shares.
type sentNotification struct {
	Receiver                     uuid.UUID
	Sender                       string
	Seq                          int16
	Data                         notificationdomain.Data
	Workspace, Project, Issue    uuid.UUID
	Event                        uuid.UUID
	TriggeredBy, IssueCreatedBy  *uuid.UUID
	Created, Updated             time.Time
	Audit, Read, Archive, Delete bool
}

// sentNotifications reads the work item's notifications in the order of their events, receivers and positions, and
// their ids.
func sentNotifications(t *testing.T, pool *pgxpool.Pool, item uuid.UUID, events ...uuid.UUID) ([]uuid.UUID, []sentNotification) {
	t.Helper()
	rows, err := pool.Query(pgtest.Soon(t), `SELECT id, receiver_id, sender, change_seq, data, workspace_id, project_id, issue_id, event_id, triggered_by_id,
		issue_created_by_id, created_at, updated_at, created_by_id IS NOT NULL OR updated_by_id IS NOT NULL, read_at IS NOT NULL,
		archived_at IS NOT NULL OR snoozed_till IS NOT NULL, deleted_at IS NOT NULL
		FROM notifications WHERE issue_id = $1 ORDER BY array_position($2::uuid[], event_id), receiver_id, change_seq`, item, events)
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	var ids []uuid.UUID
	var got []sentNotification
	for rows.Next() {
		var id uuid.UUID
		var n sentNotification
		var data []byte
		if err := rows.Scan(&id, &n.Receiver, &n.Sender, &n.Seq, &data, &n.Workspace, &n.Project, &n.Issue, &n.Event, &n.TriggeredBy,
			&n.IssueCreatedBy, &n.Created, &n.Updated, &n.Audit, &n.Read, &n.Archive, &n.Delete); err != nil {
			t.Fatal(err)
		}
		if err := json.Unmarshal(data, &n.Data); err != nil {
			t.Fatal(err)
		}
		n.Created, n.Updated = n.Created.UTC(), n.Updated.UTC()
		ids, got = append(ids, id), append(got, n)
	}
	if err := rows.Err(); err != nil {
		t.Fatal(err)
	}
	return ids, got
}

// fanoutOf is the arguments of the one notification.fanout job of the event of type on the work item item: the event
// as the issue module published it but its HTML (TestTheFanoutJobKeepsTheEventsPositionsWithoutItsHTML), its id, its
// moment, its actor and every change at its position.
func fanoutOf(t *testing.T, pool *pgxpool.Pool, eventType string, item uuid.UUID) notificationriver.FanoutArgs {
	t.Helper()
	rows, err := pool.Query(pgtest.Soon(t), `SELECT args FROM river_job WHERE kind = $1 AND args->>'type' = $2 AND args->>'entity_id' = $3`,
		notificationriver.FanoutKind, eventType, item.String())
	if err != nil {
		t.Fatal(err)
	}
	raws, err := pgx.CollectRows(rows, pgx.RowTo[[]byte])
	if err != nil || len(raws) != 1 {
		t.Fatalf("the fan-outs of %s on %s: %d, %v; want one", eventType, item, len(raws), err)
	}
	var job notificationriver.FanoutArgs
	if err := json.Unmarshal(raws[0], &job); err != nil {
		t.Fatal(err)
	}
	return job
}

// assignedAt is the position of the job's change assigning the account, as positionOf reads an event's; mentionedAt,
// of its first mention of the account.
func assignedAt(t *testing.T, job notificationriver.FanoutArgs, account uuid.UUID) int16 {
	t.Helper()
	return namingAt(t, job, "assignees", account)
}

func mentionedAt(t *testing.T, job notificationriver.FanoutArgs, account uuid.UUID) int16 {
	t.Helper()
	return namingAt(t, job, "mention", account)
}

// madeIt is the change of a work item's creation itself; assigning, of its creation assigning it to the account of
// the name (spec 2.3).
var madeIt = notificationdomain.ChangeSnapshot{Field: "issue", Verb: "created"}

func assigning(name *string, account *uuid.UUID) notificationdomain.ChangeSnapshot {
	return notificationdomain.ChangeSnapshot{Field: "assignees", Verb: "created", NewValue: name, NewID: account}
}

// sending is a notification a fan-out sends: its receiver, its sender, its position and its change.
type sending struct {
	receiver uuid.UUID
	sender   string
	seq      int16
	change   notificationdomain.ChangeSnapshot
}

// assertSent checks that the work item's notifications, deleted or not, are want and no other, in the order
// sentNotifications reads them: by event, in the order of events, then by receiver and position.
func assertSent(t *testing.T, pool *pgxpool.Pool, item uuid.UUID, events []uuid.UUID, want []sentNotification) {
	t.Helper()
	slices.SortStableFunc(want, func(a, b sentNotification) int {
		return cmp.Or(cmp.Compare(slices.Index(events, a.Event), slices.Index(events, b.Event)), a.Receiver.Compare(b.Receiver), cmp.Compare(a.Seq, b.Seq))
	})
	if _, got := sentNotifications(t, pool, item, events...); !reflect.DeepEqual(got, want) {
		shown, _ := json.Marshal(got)
		wanted, _ := json.Marshal(want)
		t.Errorf("the notifications of %s\n%s\nwant\n%s", item, shown, wanted)
	}
}

// webState is one of Web's states: its id, name and group.
type webState struct {
	id          uuid.UUID
	name, group string
}

// inboxPath is the path of the caller's notifications in acme.
const inboxPath = "/api/v0/workspaces/acme/notifications"

// changeNote is the account name's change of his notification id with
// body, answered 200: the notification as answered, with every key.
func (w issueWorld) changeNote(t *testing.T, name, id, body string) map[string]any {
	t.Helper()
	var note map[string]any
	decodeAnswer(t, w.send(t, name, http.MethodPatch, notePath(id), body, http.StatusOK), &note)
	return note
}

// noteIDOf is the id of the account name's one notification, deleted or
// not, of the work item item whose change is change, its field and its
// verb apart by a space.
func (w issueWorld) noteIDOf(t *testing.T, name string, item uuid.UUID, change string) string {
	t.Helper()
	ids := queryIDs(t, w.pool, `SELECT id FROM notifications WHERE receiver_id = $1 AND issue_id = $2
		AND concat_ws(' ', data->'change'->>'field', data->'change'->>'verb') = $3`, w.ids[name], item, change)
	if len(ids) != 1 {
		t.Fatalf("%s's notifications of %s's %s: %v; want one", name, item, change, ids)
	}
	return ids[0].String()
}

// storedNote is the row of the notification id as stored: its three
// states, and the moment and the writer of its last write, each as
// "name=value", null for none.
func (w issueWorld) storedNote(t *testing.T, id string) string {
	t.Helper()
	var read, archived, snoozed *time.Time
	var updated time.Time
	var by *uuid.UUID
	if err := w.pool.QueryRow(pgtest.Soon(t), `SELECT read_at, archived_at, snoozed_till, updated_at, updated_by_id FROM notifications WHERE id = $1`,
		id).Scan(&read, &archived, &snoozed, &updated, &by); err != nil {
		t.Fatal(err)
	}
	at := func(t *time.Time) string {
		if t == nil {
			return "null"
		}
		return t.UTC().Format(time.RFC3339Nano)
	}
	writer := "null"
	if by != nil {
		writer = w.names()[*by]
	}
	return fmt.Sprintf("read_at=%s archived_at=%s snoozed_till=%s updated_at=%s updated_by=%s", at(read), at(archived), at(snoozed), at(&updated), writer)
}

// wholeChange is the whole answer to the account name's change of the
// notification id with body: its status, its body and every header but
// Date, the transport's clock. The request carries one fixed
// X-Request-Id, which the answer echoes, so that two such answers can
// differ only by what they answer (the asset refusals' way of comparing a
// hidden one with a missing one).
func (w issueWorld) wholeChange(t *testing.T, name, id, body string) (int, string, http.Header) {
	t.Helper()
	req := newRequest(t, http.MethodPatch, w.base+notePath(id), w.tokens[name], []byte(body))
	req.Header.Set("X-Request-Id", "00000000-0000-4000-8000-000000000001")
	w.contract.CheckRequest(t, req)
	res, raw := send(t, req)
	w.contract.CheckResponse(t, req, res)
	header := res.Header.Clone()
	header.Del("Date")
	return res.StatusCode, string(raw), header
}

// deleting sends alice's deletion of path through the API in the background; deleted checks that it answered 204.
func (w issueWorld) deleting(t *testing.T, path string) func(t *testing.T) {
	t.Helper()
	req := newRequest(t, http.MethodDelete, w.base+path, w.tokens["alice"], nil)
	answered := sendInBackground(req)
	return func(t *testing.T) {
		t.Helper()
		got := receiveWithin(t, answered, 10*time.Second, "the deletion of "+path)
		if got.err != nil {
			t.Fatal(got.err)
		}
		w.contract.CheckResponse(t, req, got.res)
		if got.res.StatusCode != http.StatusNoContent {
			t.Fatalf("DELETE %s = %d %s; want 204", path, got.res.StatusCode, got.body)
		}
	}
}

// sentOf are the rows job's fan-out sends of the work item creator made, showing it as issue, written by actor, nil
// for nerve: sends, each in Web of acme at the event's moment, with no audit account, unread, live.
func (w issueWorld) sentOf(job notificationriver.FanoutArgs, actor, creator *uuid.UUID, issue notificationdomain.IssueSnapshot,
	sends ...sending) []sentNotification {
	rows := make([]sentNotification, len(sends))
	for i, s := range sends {
		rows[i] = sentNotification{Receiver: s.receiver, Sender: s.sender, Seq: s.seq, Data: notificationdomain.Data{Issue: issue, Change: s.change},
			Workspace: w.acme, Project: w.web, Issue: issue.ID, Event: job.EventID, TriggeredBy: actor, IssueCreatedBy: creator,
			Created: job.OccurredAt.UTC(), Updated: job.OccurredAt.UTC()}
	}
	return rows
}

// itemMade is the work item the account by creates in Web through the API, named name, in the state s and assigned to
// the assignees, as its notifications show it.
func (w issueWorld) itemMade(t *testing.T, by, name string, s webState, assignees ...uuid.UUID) notificationdomain.IssueSnapshot {
	t.Helper()
	var answer struct {
		ID         uuid.UUID `json:"id"`
		SequenceID int       `json:"sequence_id"`
	}
	body := fmt.Sprintf(`{"name":%q,"state_id":%q,"assignee_ids":%s}`, name, s.id, idArray(assignees...))
	decodeAnswer(t, w.send(t, by, http.MethodPost, "/api/v0/projects/"+w.web.String()+"/issues", body, http.StatusCreated), &answer)
	return notificationdomain.IssueSnapshot{ID: answer.ID, Name: name, SequenceID: answer.SequenceID, Identifier: "WEB", StateName: s.name,
		StateGroup: s.group}
}

// inbox is the page of the account name's notifications in acme that
// query asks for: its two keys and no other.
func (w issueWorld) inbox(t *testing.T, name, query string) inboxPage {
	t.Helper()
	req := newRequest(t, http.MethodGet, w.base+inboxPath+query, w.tokens[name], nil)
	w.contract.CheckRequest(t, req)
	res, raw := send(t, req)
	w.contract.CheckResponse(t, req, res)
	if res.StatusCode != http.StatusOK {
		t.Fatalf("GET %s as %s = %d %s, want 200", inboxPath+query, name, res.StatusCode, raw)
	}
	listKeys(t, raw, "data", "next_cursor")
	var page struct {
		Data []map[string]any `json:"data"`
		Next *string          `json:"next_cursor"`
	}
	decodeAnswer(t, string(raw), &page)
	return inboxPage{page.Data, page.Next}
}

// bobsOf are the ids of bob's notifications of item, in id order.
func (w issueWorld) bobsOf(t *testing.T, item uuid.UUID) []string {
	t.Helper()
	var ids []string
	for _, id := range queryIDs(t, w.pool, "SELECT id FROM notifications WHERE receiver_id = $1 AND issue_id = $2 ORDER BY id", w.ids["bob"], item) {
		ids = append(ids, id.String())
	}
	return ids
}

// markedBy is how many of the account name's notifications in acme his
// mark-all-read with body marks, as its answer, {marked} and no other
// key, says.
func (w issueWorld) markedBy(t *testing.T, name, body string) int {
	t.Helper()
	answer := w.send(t, name, http.MethodPost, inboxPath+"/mark-all-read", body, http.StatusOK)
	var marked int
	decodeAnswer(t, string(listKeys(t, []byte(answer), "marked")["marked"]), &marked)
	return marked
}

// unreadRows are the ids of the account name's undeleted unread
// notifications in acme as stored, whether he reads them now or not,
// sorted.
func (w issueWorld) unreadRows(t *testing.T, name string) []string {
	t.Helper()
	var ids []string
	for _, id := range queryIDs(t, w.pool, `SELECT id FROM notifications WHERE receiver_id = $1 AND workspace_id = $2 AND read_at IS NULL
		AND deleted_at IS NULL`, w.ids[name], w.acme) {
		ids = append(ids, id.String())
	}
	return slices.Sorted(slices.Values(ids))
}

// inboxIDs are the ids of the account name's notifications in acme that
// query lists, sorted (inbox).
func (w issueWorld) inboxIDs(t *testing.T, name, query string) []string {
	t.Helper()
	return slices.Sorted(slices.Values(noteIDs(w.inbox(t, name, query).rows)))
}

// unreadOf is the account name's unread counts in acme, the all tab's and
// the mentions tab's.
func (w issueWorld) unreadOf(t *testing.T, name string) (all, mentions int) {
	t.Helper()
	var counts struct {
		All      int `json:"all"`
		Mentions int `json:"mentions"`
	}
	decodeAnswer(t, w.send(t, name, http.MethodGet, inboxPath+"/unread-count", "", http.StatusOK), &counts)
	return counts.All, counts.Mentions
}

// memberRow is the id of the account name's undeleted row of table, a
// table of memberships whose column scope holds the project or the
// workspace of id.
func (w issueWorld) memberRow(t *testing.T, table, scope string, id uuid.UUID, name string) string {
	t.Helper()
	rows := queryIDs(t, w.pool, "SELECT id FROM "+table+" WHERE "+scope+" = $1 AND member_id = $2 AND deleted_at IS NULL", id, w.ids[name])
	if len(rows) != 1 {
		t.Fatalf("%s's memberships of %s in %s: %v; want one", name, id, table, rows)
	}
	return rows[0].String()
}
