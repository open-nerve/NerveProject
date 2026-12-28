package bootstrap

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue/domain"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

func activitiesOf(id uuid.UUID) string { return "/api/v0/issues/" + id.String() + "/activities" }

// These guards observe write-only resources; precheck queries may borrow and
// return the real pool's connection, which is intentionally not forbidden.
type collaborationWriteResources struct{ gates, transactions int }

func (r *collaborationWriteResources) Enter(context.Context, ...uuid.UUID) (func(), error) {
	r.gates++
	return func() {}, nil
}

func (r *collaborationWriteResources) WithinTx(context.Context, func(context.Context) error) error {
	r.transactions++
	return fmt.Errorf("precheck acquired write transaction")
}

func commentPath(id uuid.UUID) string { return "/api/v0/issue-comments/" + id.String() }

func commentReactionsOf(id uuid.UUID) string { return commentPath(id) + "/reactions" }

func addCommentReaction(t *testing.T, w issueWorld, actor string, id uuid.UUID, value string) answeredCommentReaction {
	t.Helper()
	var r answeredCommentReaction
	decodeAnswer(t, w.send(t, actor, http.MethodPost, commentReactionsOf(id), fmt.Sprintf(`{"reaction":%q}`, value), 201), &r)
	return r
}

type answeredComment struct {
	ID        uuid.UUID  `json:"id"`
	IssueID   uuid.UUID  `json:"issue_id"`
	ActorID   uuid.UUID  `json:"actor_id"`
	HTML      string     `json:"comment_html"`
	EditedAt  *time.Time `json:"edited_at"`
	CreatedAt time.Time  `json:"created_at"`
	UpdatedAt time.Time  `json:"updated_at"`
	Reactions []any      `json:"reactions"`
}

func commentsOf(id uuid.UUID) string { return "/api/v0/issues/" + id.String() + "/comments" }

func mentionHTML(ids ...uuid.UUID) string {
	html := "<p>Hello</p>"
	for _, id := range ids {
		html += `<mention-component entity_name="user_mention" entity_identifier="` + id.String() + `"></mention-component>`
	}
	return html
}

// waitUniqueLinkCrawl waits only for a fresh seed or first use of this exact
// link/URL pair. A duplicate or historical match fails instead of hiding work.
func waitUniqueLinkCrawl(t *testing.T, w issueWorld, link answeredLink) {
	t.Helper()
	tick := time.NewTicker(25 * time.Millisecond)
	defer tick.Stop()
	deadline := time.NewTimer(15 * time.Second)
	defer deadline.Stop()
	for {
		var count, maxAttempts int
		var state, queue string
		if err := w.pool.QueryRow(pgtest.Soon(t), `SELECT count(*),coalesce(min(state::text),''),coalesce(min(queue),''),coalesce(min(max_attempts),0) FROM river_job WHERE kind='issue.crawl_link' AND args->>'link_id'=$1 AND args->>'url'=$2`, link.ID.String(), link.URL).Scan(&count, &state, &queue, &maxAttempts); err != nil {
			t.Fatal(err)
		}
		if count != 1 || queue != "default" || maxAttempts != 3 {
			t.Fatalf("crawl jobs=%d queue=%s attempts=%d; want unique default/3 for %s %q", count, queue, maxAttempts, link.ID, link.URL)
		}
		if state == "completed" {
			return
		}
		select {
		case <-tick.C:
		case <-deadline.C:
			t.Fatalf("crawl job state=%s; want completed for %s %q", state, link.ID, link.URL)
		}
	}
}

func descriptionRows(t *testing.T, w issueWorld, table string, id uuid.UUID) string {
	t.Helper()
	var text string
	condition := "issue_id=$1"
	if table == "issues" {
		condition = "id=$1"
	}
	if err := w.pool.QueryRow(pgtest.Soon(t), "SELECT coalesce(jsonb_agg(to_jsonb(r) ORDER BY id),'[]')::text FROM "+table+" r WHERE "+condition, id).Scan(&text); err != nil {
		t.Fatal(err)
	}
	return text
}

func descriptionAudit(t *testing.T, w issueWorld, id uuid.UUID) string {
	t.Helper()
	var text string
	if err := w.pool.QueryRow(pgtest.Soon(t), "SELECT (to_jsonb(i)-'description_html'-'description_stripped')::text FROM issues i WHERE id=$1", id).Scan(&text); err != nil {
		t.Fatal(err)
	}
	return text
}

func savedVersion(t *testing.T, w issueWorld, id uuid.UUID) domain.DescriptionVersion {
	t.Helper()
	var v domain.DescriptionVersion
	if err := w.pool.QueryRow(pgtest.Soon(t), `SELECT id,owned_by_id,created_by_id,updated_by_id,description_html,coalesce(description_stripped,''),last_saved_at,created_at,updated_at FROM issue_description_versions WHERE issue_id=$1 AND deleted_at IS NULL ORDER BY last_saved_at DESC,id DESC LIMIT 1`, id).Scan(&v.ID, &v.OwnedByID, &v.CreatedByID, &v.UpdatedByID, &v.HTML, &v.Text, &v.LastSavedAt, &v.CreatedAt, &v.UpdatedAt); err != nil {
		t.Fatal(err)
	}
	return v
}

func patchDescription(t *testing.T, w issueWorld, actor string, id uuid.UUID, html string) {
	t.Helper()
	w.send(t, actor, http.MethodPatch, "/api/v0/issues/"+id.String(), fmt.Sprintf(`{"description_html":%q}`, html), 200)
}

func versionsOf(id uuid.UUID) string {
	return "/api/v0/issues/" + id.String() + "/description-versions"
}

type versionReadOnly struct{}

func (versionReadOnly) Enter(context.Context, ...uuid.UUID) (func(), error) {
	return nil, errors.New("read used write gate")
}

func (versionReadOnly) WithinTx(context.Context, func(context.Context) error) error {
	return errors.New("read used write transaction")
}

func linkPath(id uuid.UUID) string { return "/api/v0/issue-links/" + id.String() }

type answeredLink struct {
	ID          uuid.UUID           `json:"id"`
	IssueID     uuid.UUID           `json:"issue_id"`
	URL         string              `json:"url"`
	Title       *string             `json:"title"`
	Metadata    shared.LinkMetadata `json:"metadata"`
	CreatedByID *uuid.UUID          `json:"created_by_id"`
	CreatedAt   time.Time           `json:"created_at"`
	UpdatedAt   time.Time           `json:"updated_at"`
}

func linksOf(id uuid.UUID) string { return "/api/v0/issues/" + id.String() + "/links" }

func createLink(t *testing.T, w issueWorld, who string, id uuid.UUID, url string) answeredLink {
	t.Helper()
	var got answeredLink
	decodeAnswer(t, w.send(t, who, http.MethodPost, linksOf(id), linkBody(url, nil), 201), &got)
	return got
}

func reactionsOf(id uuid.UUID) string { return "/api/v0/issues/" + id.String() + "/reactions" }

// relationPath is the path of the relation id.
func relationPath(id uuid.UUID) string {
	return "/api/v0/issue-relations/" + id.String()
}

// relationsOf is the path of the relations of the work item id.
func relationsOf(id uuid.UUID) string {
	return "/api/v0/issues/" + id.String() + "/relations"
}

// relating is the body that relates a work item, as kind, to the work
// items ids, in their order.
func relating(kind string, ids ...uuid.UUID) string {
	return `{"relation_type":"` + kind + `","issue_ids":` + idArray(ids...) + `}`
}

// answeredRelation is a relation as an answer has it.
type answeredRelation struct {
	ID           uuid.UUID    `json:"id"`
	RelationType string       `json:"relation_type"`
	Issue        countedIssue `json:"issue"`
	CreatedAt    time.Time    `json:"created_at"`
}

func (w issueWorld) newComment(t *testing.T, by string, id uuid.UUID) answeredComment {
	t.Helper()
	var c answeredComment
	decodeAnswer(t, w.send(t, by, http.MethodPost, commentsOf(id), `{"comment_html":"<p>Before</p>"}`, 201), &c)
	return c
}

func (w issueWorld) newCommentReactionPath(t *testing.T) string {
	t.Helper()
	c := w.newComment(t, "alice", w.newWorkItem(t))
	w.send(t, "alice", http.MethodPost, commentReactionsOf(c.ID), `{"reaction":"128077"}`, 201)
	return commentReactionsOf(c.ID) + "/128077"
}

// deletedAt is the moment the row id of table was deleted.
func (w issueWorld) deletedAt(t *testing.T, table string, id uuid.UUID) time.Time {
	t.Helper()
	var at time.Time
	if err := w.pool.QueryRow(pgtest.Soon(t), "SELECT deleted_at FROM "+table+" WHERE id = $1", id).Scan(&at); err != nil {
		t.Fatal(err)
	}
	return at
}

func (w issueWorld) newReactionPath(t *testing.T) string {
	t.Helper()
	id := w.newWorkItem(t)
	w.send(t, "alice", http.MethodPost, reactionsOf(id), `{"reaction":"128077"}`, http.StatusCreated)
	return reactionsOf(id) + "/128077"
}

// relationDeletion is how the relation id stands (rowDeletion).
func (w issueWorld) relationDeletion(t *testing.T, id uuid.UUID, at time.Time) string {
	t.Helper()
	return w.rowDeletion(t, "issue_relations", id, at)
}

// rowDeletion is how the row id of table stands: "undeleted", or "deleted
// by <account> at the moment" when it was deleted and written last at at,
// else "... at another moment", an account by its name in the world.
func (w issueWorld) rowDeletion(t *testing.T, table string, id uuid.UUID, at time.Time) string {
	t.Helper()
	var deleted *time.Time
	var by uuid.UUID
	var written time.Time
	if err := w.pool.QueryRow(pgtest.Soon(t), "SELECT deleted_at, updated_by_id, updated_at FROM "+table+" WHERE id = $1", id).Scan(
		&deleted, &by, &written); err != nil {
		t.Fatal(err)
	}
	if deleted == nil {
		return "undeleted"
	}
	when := "at the moment"
	if !deleted.Equal(at) || !written.Equal(at) {
		when = "at another moment"
	}
	return "deleted by " + w.names()[by] + " " + when
}

// listedRelations are the relations the account name lists of the work
// item id, in their order, each as "<type> <other work item's name>".
func (w issueWorld) listedRelations(t *testing.T, name string, id uuid.UUID) []string {
	t.Helper()
	var said []string
	for _, r := range listIn[answeredRelation](t, w.send(t, name, http.MethodGet, relationsOf(id), "", http.StatusOK)) {
		said = append(said, r.RelationType+" "+r.Issue.Name)
	}
	return said
}

// storedRelations are the undeleted relations, sorted, each as "<work
// item> <type> <work item>, in <project's identifier>, by <maker>, <last
// writer> at <moment>", the work items by their names, an account by its
// name in the world, the moment "the moment" when it was made and changed
// last at at, else "another moment".
func (w issueWorld) storedRelations(t *testing.T, at time.Time) []string {
	t.Helper()
	rows, err := w.pool.Query(pgtest.Soon(t), `SELECT i.name, r.relation_type, o.name, p.identifier, r.created_by_id, r.updated_by_id,
		r.created_at, r.updated_at FROM issue_relations r JOIN issues i ON i.id = r.issue_id JOIN issues o ON o.id = r.related_issue_id
		JOIN projects p ON p.id = r.project_id WHERE r.deleted_at IS NULL`)
	if err != nil {
		t.Fatal(err)
	}
	names := w.names()
	lines, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (string, error) {
		var from, kind, to, project string
		var madeBy, changedBy uuid.UUID
		var madeAt, changedAt time.Time
		if err := row.Scan(&from, &kind, &to, &project, &madeBy, &changedBy, &madeAt, &changedAt); err != nil {
			return "", err
		}
		when := "at the moment"
		if !madeAt.Equal(at) || !changedAt.Equal(at) {
			when = "at another moment"
		}
		return from + " " + kind + " " + to + ", in " + project + ", by " + names[madeBy] + ", " + names[changedBy] + " " + when, nil
	})
	if err != nil {
		t.Fatal(err)
	}
	return slices.Sorted(slices.Values(lines))
}

// relationRows are the rows of the work item item's activity on its
// relations (rows 20–23 of M4 design 3.13), in their ids' order, each as
// "<actor>: <verb> <field> <old value> → <new value>, <old work item> →
// <new work item>, in <project's identifier>, <comment>", a work item by
// its name, none for NULL, and " at the moment" when it was made at at.
func (w issueWorld) relationRows(t *testing.T, item uuid.UUID, at time.Time) []string {
	t.Helper()
	rows, err := w.pool.Query(pgtest.Soon(t), `SELECT a.actor_id, a.verb, a.field, a.old_value, a.new_value, coalesce(o.name, 'none'),
		coalesce(n.name, 'none'), p.identifier, a.comment, a.created_at FROM issue_activities a JOIN projects p ON p.id = a.project_id
		LEFT JOIN issues o ON o.id = a.old_identifier LEFT JOIN issues n ON n.id = a.new_identifier
		WHERE a.issue_id = $1 AND a.field IN ('relates_to', 'duplicate', 'blocked_by', 'blocking') ORDER BY a.id`, item)
	if err != nil {
		t.Fatal(err)
	}
	names := w.names()
	said, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (string, error) {
		var actor uuid.UUID
		var verb, field, oldValue, newValue, oldItem, newItem, project, comment string
		var madeAt time.Time
		if err := row.Scan(&actor, &verb, &field, &oldValue, &newValue, &oldItem, &newItem, &project, &comment, &madeAt); err != nil {
			return "", err
		}
		line := names[actor] + ": " + verb + " " + field + " " + oldValue + " → " + newValue + ", " + oldItem + " → " + newItem + ", in " +
			project + ", " + comment
		if madeAt.Equal(at) {
			line += " at the moment"
		}
		return line, nil
	})
	if err != nil {
		t.Fatal(err)
	}
	return said
}
