package bootstrap

import (
	"context"
	"encoding/json"
	"fmt"
	"maps"
	"net/http"
	"slices"
	"strings"
	"testing"
	"unicode/utf8"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue"
	"github.com/open-nerve/NerveProject/server/internal/modules/mcp"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

func detailRows(t *testing.T, a mcp.Answer, section string) []map[string]any {
	t.Helper()
	rows, ok := a.Data[section].([]map[string]any)
	if !ok || a.Status != "ok" {
		t.Fatal("missing section", section, a.Code)
	}
	return rows
}

func detailState(t *testing.T, w issueWorld, id uuid.UUID) map[string]string {
	t.Helper()
	out := itemRows(t, w, id)
	var notifications, visits string
	if err := w.pool.QueryRow(t.Context(), `SELECT
		(SELECT coalesce(jsonb_agg(to_jsonb(n) ORDER BY id), '[]')::text FROM notifications n),
		(SELECT coalesce(jsonb_agg(to_jsonb(v) ORDER BY id), '[]')::text FROM user_recent_visits v)`).Scan(&notifications, &visits); err != nil {
		t.Fatal(err)
	}
	out["notifications"], out["visits"] = notifications, visits
	return out
}

func TestMCPIssueDetailNewestComments(t *testing.T) {
	t.Parallel()
	w := newDetailWorld(t, "bob")
	id := w.newWorkItemIn(t, w.web, `{"name":"Discussion"}`)
	w.newWorkItemIn(t, w.web, `{"name":"Other"}`)
	for n := range 6 {
		w.send(t, "alice", http.MethodPost, commentsOf(id), fmt.Sprintf(`{"comment_html":"<p>note %d</p>"}`, n), 201)
	}
	// Tie enough rows to cross a page boundary.
	if _, err := w.pool.Exec(t.Context(), `UPDATE issue_comments SET created_at=(SELECT max(created_at) FROM issue_comments WHERE issue_id=$1)
		WHERE id IN (SELECT id FROM issue_comments WHERE issue_id=$1 ORDER BY created_at DESC,id DESC LIMIT 3)`, id); err != nil {
		t.Fatal(err)
	}
	want := queryIDs(t, w.pool, "SELECT id FROM issue_comments WHERE issue_id=$1 ORDER BY created_at DESC,id DESC", id)
	addCommentReaction(t, w.issueWorld, "bob", want[0], "10084")
	var rest struct{ Data []answeredComment }
	decodeAnswer(t, w.send(t, "bob", http.MethodGet, commentsOf(id)+"?limit=2", "", 200), &rest)
	if len(rest.Data) != 2 || rest.Data[0].ID != want[5] || rest.Data[1].ID != want[4] {
		t.Fatal("REST order changed")
	}
	before := detailState(t, w.issueWorld, id)
	args := map[string]any{"issue": "WEB-1"}
	var ids []uuid.UUID
	for page := range 3 {
		a := w.read(t, args)
		rows := detailRows(t, a, "comments")
		if len(rows) != 2 || a.Data["revision"] == nil {
			t.Fatal("default window or revision")
		}
		for _, row := range rows {
			ref, _ := row["ref"].(string)
			p, c, ok := w.q.Resolve("comment", ref)
			if !ok || p != w.web || row["at"] == nil || row["author"] == "" || row["text"] == nil {
				t.Fatal("unusable comment")
			}
			ids = append(ids, c)
		}
		if page == 0 {
			if rows[0]["at"] != rows[1]["at"] || rows[0]["reactions"] == nil {
				t.Fatal("time or reactions omitted")
			}
			if a.Next == nil || a.Next.Tool != "get_issue" {
				t.Fatal("missing continuation")
			}
			for key, value := range map[string]any{"include": "activities", "issue": "WEB-2", "comments_limit": float64(1)} {
				bad := maps.Clone(a.Next.Arguments)
				bad[key] = value
				if w.read(t, bad).Status == "ok" {
					t.Fatal("mixed section, page size or issue", key)
				}
			}
			w.q.Version++
			if w.read(t, a.Next.Arguments).Status == "ok" {
				t.Fatal("section cursor survived replacement")
			}
			w.q.Version--
		}
		if (a.Next == nil) != (page == 2) {
			t.Fatal("wrong page count", page)
		}
		if a.Next != nil {
			args = a.Next.Arguments
		}
	}
	if !slices.Equal(ids, want) {
		t.Fatal("order, tie or continuation lost data")
	}
	if !maps.Equal(before, detailState(t, w.issueWorld, id)) {
		t.Fatal("read changed business state")
	}
}

func TestMCPIssueDetailRestrictedHistory(t *testing.T) {
	t.Parallel()
	w := newDetailWorld(t, "bob")
	source := w.newWorkItemIn(t, w.web, `{"name":"Source"}`)
	local := w.newWorkItemIn(t, w.web, `{"name":"Local"}`)
	other := createdProject(t, w.contract, w.base, w.tokens["alice"], "acme", "Other", "OPS")
	w.makeMember(t, "bob", other, shared.RoleMember)
	outside := w.newWorkItemIn(t, other, `{"name":"private-related"}`)
	w.send(t, "alice", http.MethodPost, relationsOf(source), relating("blocking", outside), 201)
	w.send(t, "alice", http.MethodPost, relationsOf(source), relating("blocking", local), 201)
	if len(activityPage(t, w.issueWorld, "bob", activitiesOf(source)).Data) != 3 {
		t.Fatal("native caller must see both links")
	}
	args := map[string]any{"issue": "WEB-1", "include": []any{"activities", "relations"}}
	check := func(visible int) {
		a := w.read(t, args)
		if len(detailRows(t, a, "relations")) != visible || len(detailRows(t, a, "activities")) != visible+1 {
			t.Fatal("hidden relationship changed visible history", visible)
		}
		raw, _ := json.Marshal(a)
		if visible == 1 && (strings.Contains(string(raw), "private-related") || strings.Contains(string(raw), "OPS-1")) {
			t.Fatal("hidden history in response")
		}
	}
	check(1)
	w.q.Projects = append(w.q.Projects, mcp.Project{ID: other, Identifier: "OPS", Keys: w.q.Projects[0].Keys, Epoch: 1, OwnOnly: true})
	check(1)
	w.q.Projects[1].OwnOnly = false
	check(2)
	w.q.Projects = w.q.Projects[:1]
	w.send(t, "alice", http.MethodDelete, "/api/v0/issues/"+outside.String(), "", 204)
	check(1)
}

func TestMCPIssueDetailProjectionAndSize(t *testing.T) {
	t.Parallel()
	w := newDetailWorld(t, "bob")
	parent := w.newWorkItemIn(t, w.web, `{"name":"Parent"}`)
	id := w.newWorkItemIn(t, w.web, fmt.Sprintf(`{"name":"Body","parent_id":%q}`, parent))
	w.newWorkItemIn(t, w.web, fmt.Sprintf(`{"name":"Child","parent_id":%q}`, id))
	patchDescription(t, w.issueWorld, "alice", id, "<p>"+strings.Repeat("界", 1600)+"</p>")
	for n := range 10 {
		w.send(t, "alice", http.MethodPost, commentsOf(id), fmt.Sprintf(`{"comment_html":"<p>%d %s</p>"}`, n, strings.Repeat("语", 1500)), 201)
	}
	a := w.read(t, map[string]any{"issue": "WEB-2", "include": []any{"description", "parent", "children", "versions"}})
	if !a.Truncated || utf8.RuneCountInString(a.Data["description"].(string)) != 1200 || len(detailRows(t, a, "parent")) != 1 || len(detailRows(t, a, "children")) != 1 || len(detailRows(t, a, "versions")) != 1 {
		t.Fatal("body projection")
	}
	delete(w.q.Projects[0].Keys, "R.versions")
	if w.read(t, map[string]any{"issue": "WEB-2", "include": "versions"}).Status == "ok" {
		t.Fatal("missing version grant")
	}
	var got []string
	args := map[string]any{"issue": "WEB-2", "comments_limit": float64(10)}
	for page := range 10 {
		a := w.read(t, args)
		raw, err := json.Marshal(a)
		if err != nil || len(raw) > 16*1024 || !a.Truncated || !utf8.Valid(raw) {
			t.Fatal("detail size", len(raw), err)
		}
		for _, row := range detailRows(t, a, "comments") {
			got = append(got, strings.Fields(row["text"].(string))[0])
		}
		t.Logf("page %d: %d B", page+1, len(raw))
		if a.Next == nil {
			break
		}
		args = a.Next.Arguments
	}
	if !slices.Equal(got, []string{"9", "8", "7", "6", "5", "4", "3", "2", "1", "0"}) {
		t.Fatal("budget skipped or repeated a comment")
	}
}

// A private pool serves one sequential, read-only call. Observe statement
// names and row counts only. The ascending REST query must never be used.
type detailTrace struct {
	queries, latest, ascending int
	rows                       int64
}
type commentQuery struct{}

func (d *detailTrace) TraceQueryStart(ctx context.Context, _ *pgx.Conn, v pgx.TraceQueryStartData) context.Context {
	d.queries++
	switch listStatementName(v.SQL) {
	case "LatestComments":
		d.latest++
		return context.WithValue(ctx, commentQuery{}, true)
	case "Comments":
		d.ascending++
	}
	return ctx
}

func (d *detailTrace) TraceQueryEnd(ctx context.Context, _ *pgx.Conn, v pgx.TraceQueryEndData) {
	if ctx.Value(commentQuery{}) == true {
		d.rows += v.CommandTag.RowsAffected()
	}
}

func TestMCPIssueDetailCommentQueryWindow(t *testing.T) {
	t.Parallel()
	w := newDetailWorld(t, "bob")
	id := w.newWorkItemIn(t, w.web, `{"name":"window"}`)
	for range 12 {
		w.newComment(t, "alice", id)
	}
	trace := &detailTrace{}
	cfg := w.pool.Config()
	cfg.MaxConns = 1
	cfg.ConnConfig.Tracer = trace
	pool, err := pgxpool.NewWithConfig(t.Context(), cfg)
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	w.c = composedOn(pool, moduleConfig)
	w.c.live.issue = issue.New(w.c.issueDeps())
	a := w.read(t, map[string]any{"issue": "WEB-1"})
	n := trace.queries
	if trace.ascending != 0 || trace.latest != 1 || trace.rows != 3 || a.Next == nil {
		t.Fatal("default query read beyond limit + probe", trace)
	}
	b := w.read(t, a.Next.Arguments)
	if trace.ascending != 0 || trace.latest != 2 || trace.rows != 6 || b.Next == nil {
		t.Fatal("second query scanned old pages", trace)
	}
	t.Logf("first and second pages used %d and %d statements including BEGIN and COMMIT, %d latest-comment rows", n, trace.queries-n, trace.rows)
}
