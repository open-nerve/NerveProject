package bootstrap

import (
	"encoding/json"
	"fmt"
	"net/http"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
)

// limitPage is what a list's page answers besides its rows, as the
// contract documents it (M8 P3b spec §2.8, re-111 m1).
type limitPage int

// The pages.
const (
	nextCursor limitPage = iota // the rows and next_cursor
	withTotal                   // the rows, next_cursor and total
	rowsOnly                    // the rows alone: searchIssues'
)

// limitDefaultCase is a row of limitDefaultCases: a list's default of
// limit, and what its page answers besides its rows.
type limitDefaultCase struct {
	contractDefault
	page limitPage
}

// limitDefaultCases are the contract's defaults of limit, a row each
// (M8 P3b spec §2.8). TestEveryContractDefaultHasAServerCase holds them and
// stringDefaultCases to the contract's defaults, one for one;
// TestListsWithoutALimitAnswerAPageOfFifty runs each row on a cell of its
// own, and fails on a row it has no cell for.
var limitDefaultCases = []limitDefaultCase{
	{contractDefault{"listDraftAssetPreparations", "limit", "50"}, nextCursor},
	{contractDefault{"listApiTokens", "limit", "50"}, nextCursor},
	{contractDefault{"searchIssues", "limit", "50"}, rowsOnly},
	{contractDefault{"listIssueAttachments", "limit", "50"}, nextCursor},
	{contractDefault{"listCommentAttachments", "limit", "50"}, nextCursor},
	{contractDefault{"listDraftAttachments", "limit", "50"}, nextCursor},
	{contractDefault{"listDrafts", "limit", "50"}, withTotal},
	{contractDefault{"listMemberIssues", "limit", "50"}, withTotal},
	{contractDefault{"listWorkspaceIssues", "limit", "50"}, withTotal},
	{contractDefault{"listIssues", "limit", "50"}, withTotal},
	{contractDefault{"listIntakeIssues", "limit", "50"}, withTotal},
	{contractDefault{"listIssueActivities", "limit", "50"}, nextCursor},
	{contractDefault{"listDescriptionVersions", "limit", "50"}, nextCursor},
	{contractDefault{"listIssueComments", "limit", "50"}, nextCursor},
	{contractDefault{"listNotifications", "limit", "50"}, nextCursor},
	{contractDefault{"listWebhookDeliveries", "limit", "50"}, nextCursor},
	{contractDefault{"listApiCalls", "limit", "50"}, nextCursor},
	{contractDefault{"listConnectionHistory", "limit", "50"}, nextCursor},
}

// pastAPage is how many rows the cells seed for each list: one more than a
// page of fifty. A list's total is this, where it answers one.
const pastAPage = 51

// Each list whose contract documents limit=50 answers a page of fifty
// rows when the request leaves limit out (M7-M8-06.1; M8 P3b spec §2.8,
// R10), in one world (seedPagesPastFifty) where each of them has at least
// 51 rows for alice. Its cell (checkLimit) holds that the request is sent
// without limit and that the page has fifty rows; a next_cursor, but on
// searchIssues', which answers its rows alone; and the 51 seeded as its
// total on the five lists that answer one. Each goes through its own
// operation's handler, use case or query to shared.PageSize, which a
// class-wide cell could not tell apart.
func TestListsWithoutALimitAnswerAPageOfFifty(t *testing.T) {
	t.Parallel()
	w := newIssueWorld(t)
	paths := w.seedPagesPastFifty(t)
	for _, row := range limitDefaultCases {
		t.Run(row.op, func(t *testing.T) {
			path, ok := paths[row.op]
			if !ok {
				t.Fatalf("no cell holds %s's %s=%s, a default of the contract", row.op, row.param, row.value)
			}
			w.checkLimit(t, row, path)
		})
	}
}

// limitAnswer is a list's page as checkLimit reads it.
type limitAnswer struct {
	Data  []json.RawMessage `json:"data"`
	Next  *string           `json:"next_cursor"`
	Total *int64            `json:"total"`
}

// checkLimit holds the cell of row on path, alice's list of 51 rows or
// more, its query writing the list's other defaults out: left without
// limit, the request is sent without it (leftOut), and the page has fifty
// rows, a next_cursor unless the page is rowsOnly, and a total of 51
// where it is withTotal. Written out at the default, limit=50 answers the
// same, byte for byte; limit=51 lists 51 rows, so the list has more than
// its default's page.
func (w issueWorld) checkLimit(t *testing.T, row limitDefaultCase, path string) {
	t.Helper()
	answer := w.leftOut(t, "alice", path, row.param)
	var page limitAnswer
	decodeAnswer(t, answer, &page)
	if len(page.Data) != 50 {
		t.Errorf("GET %s without limit lists %d rows; want 50", path, len(page.Data))
	}
	if row.page != rowsOnly && (page.Next == nil || *page.Next == "") {
		t.Errorf("GET %s without limit answers next_cursor %v; want one", path, page.Next)
	}
	if row.page == withTotal && (page.Total == nil || *page.Total != pastAPage) {
		t.Errorf("GET %s without limit answers total %v; want %d, the rows seeded", path, page.Total, pastAPage)
	}
	written := w.send(t, "alice", http.MethodGet, withParam(path, row.param, row.value), "", http.StatusOK)
	// The retention boundary moves between HTTP calls. Compare all other
	// fields including the cursor and verify the boundary is monotonic.
	if row.op == "listConnectionHistory" {
		normalize := func(raw string) (string, time.Time) {
			var body map[string]json.RawMessage
			decodeAnswer(t, raw, &body)
			var cutoff time.Time
			if err := json.Unmarshal(body["retention_starts_at"], &cutoff); err != nil || cutoff.IsZero() {
				t.Fatal("invalid retention boundary")
			}
			delete(body, "retention_starts_at")
			b, _ := json.Marshal(body)
			return string(b), cutoff
		}
		var from, to time.Time
		answer, from = normalize(answer)
		written, to = normalize(written)
		if to.Before(from) {
			t.Fatal("history boundary moved backwards")
		}
	}
	if written != answer {
		t.Errorf("GET %s with %s=%s answers %d bytes unlike the %d without it", path, row.param, row.value, len(written), len(answer))
	}
	var more limitAnswer
	decodeAnswer(t, w.send(t, "alice", http.MethodGet, withParam(path, row.param, "51"), "", http.StatusOK), &more)
	if len(more.Data) != pastAPage {
		t.Errorf("GET %s with %s=51 lists %d rows; want %d", path, row.param, len(more.Data), pastAPage)
	}
}

// seedPagesPastFifty gives each list of limitDefaultCases 51 rows or more
// for alice, and answers its path, its query writing the list's other
// defaults out (as stringDefaultCases' cells do), so that a cell shows
// limit's alone:
//   - through the API: 51 work items of Web assigned to alice and named
//     Paged, which Web's, acme's and alice's assigned lists and the search
//     for Paged list; bob's 51 comments on the first, each notifying alice,
//     its creator; 51 descriptions of the second saved by alice and bob in
//     turns, a version and an activity each (a save merges only into the
//     saver's own latest version, issue/domain CanMergeDescriptionVersion);
//     alice's 51 drafts, and 51 uploads she prepares on the last; her 51
//     personal access tokens; 51 work items she submits to Web's intake;
//     her webhook, which takes no event;
//   - written directly (as BS/asset_attachment_capacity_fixture_test.go
//     does): 51 uploaded, bound attachments of the first work item, of
//     bob's last comment and of the last draft; 51 rows of the webhook's
//     log rendered for alice. These rows prove the page, not an upload, a
//     publication or a delivery;
//   - her calls: her writes above, the writer's rows waited for (a traced
//     write last, awaitCall).
//
// It waits, last, for the notifications' fan-outs.
func (w issueWorld) seedPagesPastFifty(t *testing.T) map[string]string {
	t.Helper()
	alice, web := w.ids["alice"], w.web.String()
	items := make([]uuid.UUID, pastAPage)
	for n := range items {
		items[n] = w.newWorkItemIn(t, w.web, fmt.Sprintf(`{"name":"Paged %02d","assignee_ids":[%q]}`, n, alice))
	}
	var comment answeredComment
	for range pastAPage {
		decodeAnswer(t, w.send(t, "bob", http.MethodPost, commentsOf(items[0]), `{"comment_html":"<p>Paged</p>"}`, http.StatusCreated), &comment)
	}
	for n := range pastAPage {
		w.send(t, []string{"alice", "bob"}[n%2], http.MethodPatch, "/api/v0/issues/"+items[1].String(),
			fmt.Sprintf(`{"description_html":"<p>Version %d</p>"}`, n), http.StatusOK)
	}
	var draft draftHTTP
	for range pastAPage {
		draft = createDraftHTTP(t, w, "alice", fmt.Sprintf(`{"project_id":%q,"payload":{}}`, web))
	}
	for n := range pastAPage {
		prepareAssetHTTP(t, w, "alice", "DRAFT_ISSUE_ATTACHMENT", attachmentScope("draft", draft.ID), fmt.Sprintf("paged-%02d.txt", n), "text/plain", 1)
	}
	for range pastAPage {
		createPAT(t, w.contract, w.base, w.tokens["alice"])
	}
	w.intakeOn(t)
	for n := range pastAPage {
		w.send(t, "alice", http.MethodPost, "/api/v0/projects/"+web+"/intake-issues", fmt.Sprintf(`{"name":"Inbox %02d"}`, n), http.StatusCreated)
	}
	hook := w.newHook(t, "alice", "acme", hookBody("http://127.0.0.1:9/paged"))
	w.seedPageRows(t, items[0], comment.ID, draft.ID, hook.ID)
	if _, err := w.pool.Exec(pgtest.Soon(t), `INSERT INTO delegation_events (id,actor_id,connection_id,event,created_at)
 SELECT uuidv7(),$1,$2,'consent',now() FROM generate_series(1,$3::int)`, alice, uuid.NewV7(), pastAPage); err != nil {
		t.Fatal(err)
	}
	marker := tracedRequest(t, "p3b-limit-marker", "p3b-test/1.0", http.MethodPatch, w.base+"/api/v0/me", w.tokens["alice"], `{"first_name":"Paged"}`)
	if res, out := send(t, marker); res.StatusCode != http.StatusOK {
		t.Fatalf("PATCH /me = %d %s, want 200", res.StatusCode, out)
	}
	awaitCall(t, w.pool, "p3b-limit-marker")
	waitForFanouts(t, w.pool)

	acme, item, versioned, drafted := "/api/v0/workspaces/acme", items[0].String(), items[1].String(), draft.ID.String()
	return map[string]string{
		"listDraftAssetPreparations": "/api/v0/drafts/" + drafted + "/asset-preparations",
		"listApiTokens":              "/api/v0/me/api-tokens",
		"searchIssues":               acme + "/issue-search?q=Paged",
		"listIssueAttachments":       "/api/v0/issues/" + item + "/attachments",
		"listCommentAttachments":     "/api/v0/issue-comments/" + comment.ID.String() + "/attachments",
		"listDraftAttachments":       "/api/v0/drafts/" + drafted + "/attachments",
		"listDrafts":                 acme + "/drafts",
		"listMemberIssues":           acme + "/members/" + alice.String() + "/issues?relation=assigned&sub_issue=true",
		"listWorkspaceIssues":        acme + "/issues?sub_issue=true",
		"listIssues":                 "/api/v0/projects/" + web + "/issues?sub_issue=true&archived=false",
		"listIntakeIssues":           "/api/v0/projects/" + web + "/intake-issues",
		"listIssueActivities":        "/api/v0/issues/" + versioned + "/activities",
		"listDescriptionVersions":    "/api/v0/issues/" + versioned + "/description-versions",
		"listIssueComments":          commentsOf(items[0]),
		"listNotifications":          inboxPath + "?tab=all&archived=false&snoozed=false",
		"listWebhookDeliveries":      "/api/v0/webhooks/" + hook.ID.String() + "/deliveries",
		"listApiCalls":               "/api/v0/me/api-calls",
		"listConnectionHistory":      "/api/v0/me/connection-history",
	}
}

// seedPageRows writes, directly, 51 attachments alice uploaded of each of
// the work item item, the comment and the draft, each in its host's
// workspace and project, uploaded and bound; and 51 rows of the webhook
// hook's log rendered for its owner.
func (w issueWorld) seedPageRows(t *testing.T, item, comment, draft, hook uuid.UUID) {
	t.Helper()
	const attachments = `INSERT INTO file_assets (id, user_id, workspace_id, project_id, issue_id, comment_id, draft_issue_id, entity_type,
			scope_kind, attributes, size, is_uploaded, bound_at, storage_metadata, created_by_id)
		SELECT uuidv7(), $2, h.workspace_id, h.project_id, h.issue_id, h.comment_id, h.draft_id, $3, $4,
			'{"name":"paged.txt","content_type":"text/plain"}', 1, true, now(),
			'{"schema_version":1,"origin":"copy","staging":null,"final":null,"candidates":[]}', $2
		FROM (%s) AS h (workspace_id, project_id, issue_id, comment_id, draft_id) CROSS JOIN generate_series(1, $5::int)`
	for _, a := range []struct {
		purpose, scope, host string
		id                   uuid.UUID
	}{
		{"ISSUE_ATTACHMENT", "issue", "SELECT workspace_id, project_id, id, NULL::uuid, NULL::uuid FROM issues WHERE id = $1", item},
		{"COMMENT_ATTACHMENT", "comment", "SELECT workspace_id, project_id, issue_id, id, NULL::uuid FROM issue_comments WHERE id = $1", comment},
		{"DRAFT_ISSUE_ATTACHMENT", "draft", "SELECT workspace_id, project_id, NULL::uuid, NULL::uuid, id FROM draft_issues WHERE id = $1", draft},
	} {
		tag, err := w.pool.Exec(pgtest.Soon(t), fmt.Sprintf(attachments, a.host), a.id, w.ids["alice"], a.purpose, a.scope, pastAPage)
		if err != nil || tag.RowsAffected() != pastAPage {
			t.Fatalf("seeding the attachments of the %s %s: %d rows, %v; want %d", a.scope, a.id, tag.RowsAffected(), err, pastAPage)
		}
	}
	tag, err := w.pool.Exec(pgtest.Soon(t), `INSERT INTO webhook_logs (id, webhook_id, owner_id, delivery_id, event_id, event_type, attempt,
			request_url, request_headers, request_body, request_truncated, response_status, response_body, duration_ms, created_at)
		SELECT uuidv7(), id, owner_id, uuidv7(), uuidv7(), 'issue.updated', 1, url, '{}', '{}', false, 200, '', 12, now()
		FROM webhooks CROSS JOIN generate_series(1, $2::int) WHERE id = $1`, hook, pastAPage)
	if err != nil || tag.RowsAffected() != pastAPage {
		t.Fatalf("seeding the log of the webhook %s: %d rows, %v; want %d", hook, tag.RowsAffected(), err, pastAPage)
	}
}
