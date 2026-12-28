package bootstrap

import (
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
)

// seedIntake writes, directly, an intake row of the undeleted work item
// issue, by by, in the item's workspace and project: accepted, as the row of
// a work item in an ordinary state is once its triage took it out of Triage
// (M7 P2a spec 2.3). The deletion and purge guards need a row of
// intake_issues under the work item, its project and its workspace (spec
// 2.10), as P1b's need a notification (seedNotification): the guards write
// the issue module's intake rows as fixtures, so that they do not depend on
// the submission and the triage.
func seedIntake(t testing.TB, pool *pgxpool.Pool, issue, by uuid.UUID) {
	t.Helper()
	if tag, err := pool.Exec(pgtest.Soon(t), `INSERT INTO intake_issues (id, workspace_id, project_id, issue_id, status, created_by_id, updated_by_id)
		SELECT $1, workspace_id, project_id, id, 'accepted', $3, $3 FROM issues WHERE id = $2 AND deleted_at IS NULL`, uuid.NewV7(), issue, by); err != nil ||
		tag.RowsAffected() != 1 {
		t.Fatalf("seeding the intake row of %s: %d rows, %v; want 1", issue, tag.RowsAffected(), err)
	}
}

// intakeOn has alice, Web's admin, turn its intake on through the API
// (updateProject; M7 P2a spec 2.4: it is off as a project starts).
func (w issueWorld) intakeOn(t *testing.T) {
	t.Helper()
	w.send(t, "alice", http.MethodPatch, "/api/v0/projects/"+w.web.String(), `{"intake_view":true}`, http.StatusOK)
}

// submitted is the id of a work item alice submits to Web's intake through
// the API, once she has turned it on (intakeOn): in Web's triage state, its
// intake row pending.
func (w issueWorld) submitted(t *testing.T) uuid.UUID {
	t.Helper()
	w.intakeOn(t)
	var created struct {
		ID uuid.UUID `json:"id"`
	}
	decodeAnswer(t, w.send(t, "alice", http.MethodPost, "/api/v0/projects/"+w.web.String()+"/intake-issues", `{"name":"Login breaks"}`,
		http.StatusCreated), &created)
	return created.ID
}

// intakeItemPath is the path the intake work item item is changed and
// deleted at.
func intakeItemPath(item uuid.UUID) string { return "/api/v0/intake-issues/" + item.String() }

// submission is a work item a submission to an intake answered: its id,
// number and state, and the answer itself.
type submission struct {
	ID         uuid.UUID `json:"id"`
	SequenceID int       `json:"sequence_id"`
	StateID    uuid.UUID `json:"state_id"`
	raw        string
}

// intakePath is the path a work item is submitted to project's intake at;
// triagePath, the path the work item item is triaged at.
func intakePath(project uuid.UUID) string {
	return "/api/v0/projects/" + project.String() + "/intake-issues"
}

func triagePath(item uuid.UUID) string { return "/api/v0/intake-issues/" + item.String() + "/triage" }

// snoozedTill is a triage's body snoozing a work item till at; duplicateOf,
// one marking it a duplicate of target.
func snoozedTill(at time.Time) string {
	return fmt.Sprintf(`{"status":"snoozed","snoozed_till":%q}`, at.Format(time.RFC3339Nano))
}

func duplicateOf(target uuid.UUID) string {
	return fmt.Sprintf(`{"status":"duplicate","duplicate_to_id":%q}`, target)
}

// intakeIs checks the answer raw, a work item in full, carries the intake
// row want, nil for null: its times compared as instants.
func intakeIs(t *testing.T, what, raw string, want *answeredIntake) {
	t.Helper()
	got := intakeIn(t, raw)
	same := got == nil && want == nil
	if got != nil && want != nil {
		same = got.Status == want.Status && (got.SnoozedTill == nil) == (want.SnoozedTill == nil) &&
			(got.SnoozedTill == nil || got.SnoozedTill.Equal(*want.SnoozedTill)) && (got.DuplicateToID == nil) == (want.DuplicateToID == nil) &&
			(got.DuplicateToID == nil || *got.DuplicateToID == *want.DuplicateToID)
	}
	if !same {
		t.Errorf("%s answers intake %+v, want %+v", what, got, want)
	}
}

// answeredIntake is a detail's intake row, as the contract's IssueIntake
// has it.
type answeredIntake struct {
	Status        string     `json:"status"`
	SnoozedTill   *time.Time `json:"snoozed_till"`
	DuplicateToID *uuid.UUID `json:"duplicate_to_id"`
}

func (w issueWorld) effectsOf(t *testing.T, item uuid.UUID) updateEffects {
	t.Helper()
	rows, err := w.pool.Query(pgtest.Soon(t), `SELECT format('%s: %s → %s (%s → %s)', coalesce(a.field, 'null'), coalesce(a.old_value, 'null'),
		coalesce(a.new_value, 'null'), coalesce(a.old_identifier::text, 'null'), coalesce(a.new_identifier::text, 'null'))
		FROM issue_activities a JOIN issues i ON i.id = a.issue_id AND a.created_at = i.updated_at WHERE a.issue_id = $1 ORDER BY a.id`, item)
	if err != nil {
		t.Fatal(err)
	}
	e := updateEffects{changes: fanoutOf(t, w.pool, "issue.updated", item).Changes}
	if e.activity, err = pgx.CollectRows(rows, pgx.RowTo[string]); err != nil {
		t.Fatal(err)
	}
	e.mentioned = queryIDs(t, w.pool, "SELECT mention_id FROM issue_mentions WHERE issue_id = $1 AND deleted_at IS NULL ORDER BY mention_id", item)
	e.subscribers = queryIDs(t, w.pool, "SELECT subscriber_id FROM issue_subscribers WHERE issue_id = $1 AND deleted_at IS NULL ORDER BY subscriber_id", item)
	if err := w.pool.QueryRow(pgtest.Soon(t), "SELECT count(*) FROM issue_description_versions WHERE issue_id = $1 AND deleted_at IS NULL",
		item).Scan(&e.versions); err != nil {
		t.Fatal(err)
	}
	return e
}

// intakeRowDeletion is when the intake row of item was deleted, nil while
// it is not, and who changed it last.
func (w issueWorld) intakeRowDeletion(t *testing.T, item uuid.UUID) (*time.Time, uuid.UUID) {
	t.Helper()
	var at *time.Time
	var by uuid.UUID
	if err := w.pool.QueryRow(pgtest.Soon(t), "SELECT deleted_at, updated_by_id FROM intake_issues WHERE issue_id = $1", item).Scan(&at, &by); err != nil {
		t.Fatal(err)
	}
	return at, by
}

// serializeAtStatement is serialize, the second write's wait for the
// first's row of projects pinned to the second's own statement, the sqlc
// query named statement: LockProjects for a write on the work-item
// side, LockProject for one on the project or its states.
func (w issueWorld) serializeAtStatement(t *testing.T, statement string, first, second racingWrite, a, b *exchange) {
	t.Helper()
	w.serializeAtObserved(t, "projects", first, second, a, b, func(_, waiter *requestProbe) {
		sample, waiting := readRequestLock(t, pgtest.Soon(t), w.pool, waiter)
		if f := strings.Fields(sample.query); !waiting || len(f) < 3 || f[0] != "--" || f[1] != "name:" || f[2] != statement {
			t.Fatalf("the second write waits (%v) running %q; want it waiting at %s", waiting, sample.query, statement)
		}
	})
}

// triageTrail is what triages left of the work item item: its intake row's
// status and its state's name, then its activities of the intake and of
// the state, deleted ones too, each with the account it names as its
// actor, the intake's first.
func (w issueWorld) triageTrail(t *testing.T, item uuid.UUID) string {
	t.Helper()
	var trail string
	if err := w.pool.QueryRow(pgtest.Soon(t), `SELECT ii.status || ' in ' || s.name || coalesce((
			SELECT string_agg(format('; %s: %s → %s by %s', a.field, a.old_value, a.new_value, split_part(u.email, '@', 1)), '' ORDER BY a.field, a.id)
			FROM issue_activities a JOIN users u ON u.id = a.actor_id WHERE a.issue_id = i.id AND a.field IN ('intake', 'state')), '')
		FROM issues i JOIN intake_issues ii ON ii.issue_id = i.id JOIN states s ON s.id = i.state_id WHERE i.id = $1`, item).Scan(&trail); err != nil {
		t.Fatal(err)
	}
	return trail
}

func (w issueWorld) reading(name string) reader {
	return func(t *testing.T, path string) string {
		t.Helper()
		return w.send(t, name, http.MethodGet, path, "", http.StatusOK)
	}
}

func (w issueWorld) readingOn(route moduleRoute, name string) reader {
	return func(t *testing.T, path string) string {
		t.Helper()
		return route.answerWithin(t, w.contract, http.MethodGet, path, w.ids[name], "", http.StatusOK)
	}
}

// intakeOf is the page read answers of Web's intake list with query: its
// three keys, and a list of rows, never null.
func (w issueWorld) intakeOf(t *testing.T, read reader, query string) intakePage {
	t.Helper()
	raw := read(t, intakePath(w.web)+"?"+query)
	listKeys(t, []byte(raw), "total", "data", "next_cursor")
	var page intakePage
	decodeAnswer(t, raw, &page)
	if page.Data == nil {
		t.Fatalf("the intake list %s: data must be a list", raw)
	}
	return page
}

// submit has the account name submit a work item with body to Web's
// intake through the API, answered 201.
func (w issueWorld) submit(t *testing.T, name, body string) submission {
	t.Helper()
	s := submission{raw: w.send(t, name, http.MethodPost, intakePath(w.web), body, http.StatusCreated)}
	decodeAnswer(t, s.raw, &s)
	return s
}

// triage has the account name triage the work item item with body through
// the API, checks the answer is want, and returns its body.
func (w issueWorld) triage(t *testing.T, name string, item uuid.UUID, body string, want int) string {
	t.Helper()
	return w.send(t, name, http.MethodPost, triagePath(item), body, want)
}

// refusesAs has the account name send method path with body through the
// API and checks it is refused with status and the refusal (refusalOf).
func (w issueWorld) refusesAs(t *testing.T, name, method, path, body string, status int, refusal string) {
	t.Helper()
	if got := refusalOf(t, []byte(w.send(t, name, method, path, body, status)), false); got != refusal {
		t.Errorf("%s %s %s as %s = %s, want %s", method, path, body, name, got, refusal)
	}
}
