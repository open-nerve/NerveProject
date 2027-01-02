package bootstrap

import (
	"context"
	"encoding/json"
	"errors"
	"maps"
	"net/http"
	"reflect"
	"slices"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue"
	"github.com/open-nerve/NerveProject/server/internal/modules/mcp"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// A single issue module serves both callers. Record events after the real
// subscribers and let a test fail the last one, still in the write's tx.
type mcpIssueWorld struct {
	issueWorld
	route  moduleRoute
	port   mcp.IssuePort
	events []string
	fail   error
}

func newMCPIssueWorld(t *testing.T) *mcpIssueWorld {
	t.Helper()
	w := &mcpIssueWorld{issueWorld: newIssueWorld(t)}
	c := composedOn(w.pool, moduleConfig)
	d := c.issueDeps()
	d.Clock = clockAt(time.Date(2035, 2, 1, 13, 0, 0, 0, time.UTC))
	probe := shared.EventSubscriber{Name: "issue port probe", Types: issue.EventTypes(), Handle: func(ctx context.Context, e shared.Event) error {
		if _, ok := postgres.Tx(ctx); !ok {
			t.Error("event outside the original transaction")
		}
		w.events = append(w.events, e.Type)
		return w.fail
	}}
	events, err := newDispatcher(eventTypes(), append(slices.Clone(c.events.subscribers), probe))
	if err != nil {
		t.Fatal(err)
	}
	d.Events = events
	mod := issue.New(d)
	w.route = newRouteWithTimeout(t, mod.Register, moduleConfig.Server.RequestTimeout)
	w.port = mcpIssuePort{issues: mod}
	return w
}

func (w *mcpIssueWorld) scope(t *testing.T, who, right string) mcp.WorkScope {
	t.Helper()
	now := time.Now()
	const origin = "https://nerve.test"
	b := mcp.Binding{User: w.ids[who], Workspace: w.acme, Grant: uuid.New(), Connection: uuid.New(), Version: 1, Resource: origin + "/api/mcp", Issuer: origin, Client: "fixture"}
	k := mcp.Contracts{}.Inventory().Choices()
	ps := []mcp.Limit{{Project: w.web, Epoch: 1, Keys: k}}
	auth := mcp.Authorization{
		Delegation: mcp.Delegation{Binding: b, ClientKeys: k, Epoch: 1, Projects: ps, Expires: now.Add(time.Minute)},
		Current:    mcp.Current{Binding: b, Epoch: 1, Projects: ps, Active: true},
	}
	scope, err := auth.Target(w.as(t, who), w.web, right, now)
	if err != nil {
		t.Fatal(err)
	}
	return scope
}

func (w *mcpIssueWorld) as(t *testing.T, name string) context.Context {
	t.Helper()
	return shared.WithActor(pgtest.Soon(t), shared.Actor{UserID: w.ids[name]})
}

func (w *mcpIssueWorld) rest(t *testing.T, name, method, path, body string, status int) string {
	t.Helper()
	return w.route.answerWithin(t, w.contract, method, "/api/v0/"+path, w.ids[name], body, status)
}

func checkWorkSummary(t *testing.T, raw string, got mcp.WorkSummary) {
	t.Helper()
	var v struct {
		ID             uuid.UUID
		ProjectID      uuid.UUID `json:"project_id"`
		WorkspaceID    uuid.UUID `json:"workspace_id"`
		StateID        uuid.UUID `json:"state_id"`
		Name, Priority string
		SequenceID     int          `json:"sequence_id"`
		AssigneeIDs    []uuid.UUID  `json:"assignee_ids"`
		Subscribed     bool         `json:"is_subscribed"`
		UpdatedAt      time.Time    `json:"updated_at"`
		TargetDate     *shared.Date `json:"target_date"`
	}
	decodeAnswer(t, raw, &v)
	if got.ID != v.ID || got.ProjectID != v.ProjectID || got.WorkspaceID != v.WorkspaceID || got.StateID != v.StateID || got.Name != v.Name ||
		got.Priority != v.Priority || got.SequenceID != v.SequenceID || !slices.Equal(got.AssigneeIDs, v.AssigneeIDs) || got.Subscribed != v.Subscribed ||
		!got.UpdatedAt.Equal(v.UpdatedAt) || !reflect.DeepEqual(got.TargetDate, v.TargetDate) {
		t.Fatalf("port summary %+v differs from HTTP %+v", got, v)
	}
	b, err := json.Marshal(got)
	if err != nil || strings.Contains(string(b), "PRIVATE") || reflect.TypeOf(got).NumField() != 11 {
		t.Fatalf("recheck narrow projection before exposing new fields: %s %v", b, err)
	}
}

func TestMCPIssueReadPatchAndCommentShareNativeEffects(t *testing.T) {
	t.Parallel()
	w := newMCPIssueWorld(t)
	const seed = `{"name":"Fix","description_html":"<p>PRIVATE</p>"}`
	httpID := w.newWorkItemIn(t, w.web, seed)
	id := w.newWorkItemIn(t, w.web, seed)
	ctx := w.as(t, "bob")
	const path = "workspaces/acme/issues/web-2"
	read := w.rest(t, "bob", http.MethodGet, path, "", 200)
	before, err := w.port.ReadByKey(ctx, w.scope(t, "bob", "R.issue"), "acme", "web-2")
	if err != nil || before.ID != id || before.Subscribed || !strings.Contains(read, "PRIVATE") {
		t.Fatal(before, err, read)
	}
	checkWorkSummary(t, read, before)
	patch := mcp.WorkPatch{AddAssigneeIDs: &[]uuid.UUID{w.ids["bob"]}}
	body := `{"add_assignee_ids":` + idArray(w.ids["bob"]) + `}`
	restPath := "issues/" + httpID.String()
	answer := w.rest(t, "bob", http.MethodPatch, restPath, body, 200)
	result, err := w.port.PatchIssue(ctx, w.scope(t, "bob", "W.update"), id, patch)
	if err != nil || !result.Changed || !reflect.DeepEqual(result.Before, before) || !result.After.Subscribed || !slices.Equal(result.After.AssigneeIDs, *patch.AddAssigneeIDs) {
		t.Fatalf("write facts %+v, before %+v, err %v", result, before, err)
	}
	checkWorkSummary(t, w.rest(t, "bob", http.MethodGet, path, "", 200), result.After)
	counterpart := result.After
	counterpart.ID, counterpart.SequenceID = httpID, 1
	checkWorkSummary(t, answer, counterpart)
	rows := itemRows(t, w.issueWorld, id)
	for _, ids := range [][]uuid.UUID{{w.ids["bob"]}, {}} {
		w.rest(t, "bob", http.MethodPatch, restPath, `{"add_assignee_ids":`+idArray(ids...)+`}`, 200)
		unchanged, err := w.port.PatchIssue(ctx, w.scope(t, "bob", "W.update"), id, mcp.WorkPatch{AddAssigneeIDs: &ids})
		if err != nil || unchanged.Changed || !reflect.DeepEqual(unchanged.Before, result.After) || !reflect.DeepEqual(unchanged.After, result.After) ||
			!maps.Equal(rows, itemRows(t, w.issueWorld, id)) {
			t.Fatalf("unchanged assignment %+v, %v", unchanged, err)
		}
	}
	if !slices.Equal(w.events, []string{"issue.updated", "issue.updated"}) {
		t.Fatalf("one update per changed work item, got %v", w.events)
	}
	// Check cardinality before effectsOf opens a second result set.
	for _, item := range []uuid.UUID{id, httpID} {
		fanoutOf(t, w.pool, "issue.updated", item)
	}
	effects, want := w.effectsOf(t, id), w.effectsOf(t, httpID)
	if !reflect.DeepEqual(effects, want) || len(effects.activity) != 1 || !slices.Contains(effects.subscribers, w.ids["bob"]) {
		t.Fatalf("assignment activities/subscriptions/notification changed: %+v / %+v", effects, want)
	}
	const text = "Try <b>safe</b> & review"
	const comment = `{"comment_html":"<p>Try &lt;b&gt;safe&lt;/b&gt; &amp; review</p>"}`
	var said struct {
		ID        uuid.UUID
		HTML      string    `json:"comment_html"`
		CreatedAt time.Time `json:"created_at"`
	}
	decodeAnswer(t, w.rest(t, "alice", http.MethodPost, restPath+"/comments", comment, 201), &said)
	note, err := w.port.PostComment(w.as(t, "alice"), w.scope(t, "alice", "D.add"), id, text)
	if err != nil || note.IssueID != id || note.Text != text || !note.CreatedAt.Equal(said.CreatedAt) {
		t.Fatal(note, err)
	}
	var html string
	if err := w.pool.QueryRow(ctx, "SELECT comment_html FROM issue_comments WHERE id = $1 AND issue_id = $2", note.ID, id).Scan(&html); err != nil || html != said.HTML || strings.Contains(html, "<b>") {
		t.Fatal(html, said, err)
	}
	for _, cid := range []uuid.UUID{said.ID, note.ID} {
		fanoutOf(t, w.pool, "issue.comment_created", cid)
	}
	if !slices.Equal(w.events, []string{"issue.updated", "issue.updated", "issue.comment_created", "issue.comment_created"}) {
		t.Fatal(w.events)
	}
	if a, b := w.workItemStamps(t, httpID), w.workItemStamps(t, id); !slices.Equal(a, b) {
		t.Fatalf("different DB effects: %v / %v", a, b)
	}
	waitForFanouts(t, w.pool)
	for _, item := range []uuid.UUID{httpID, id} {
		_, notices := sentNotifications(t, w.pool, item)
		if len(notices) != 2 {
			t.Fatalf("assignment and comment notifications: %+v", notices)
		}
	}
}

func sameIssueRefusal(t *testing.T, raw string, err error) {
	t.Helper()
	want := problemOf(t, []byte(raw))
	got, ok := errors.AsType[*shared.Error](err)
	if !ok || got.Code != want.Code || len(got.Fields) != len(want.Errors) {
		t.Fatalf("port refused with %+v want HTTP %+v", err, want)
	}
	for i, f := range got.Fields {
		if f != shared.FieldError(want.Errors[i]) {
			t.Fatalf("port field %+v want HTTP %+v", f, want.Errors[i])
		}
	}
}

func TestMCPIssueValidationDenialsAndRollback(t *testing.T) {
	t.Parallel()
	w := newMCPIssueWorld(t)
	id := w.newWorkItemIn(t, w.web, `{"name":"Fix"}`)
	path := "issues/" + id.String()
	rows := itemRows(t, w.issueWorld, id)
	for _, tc := range []struct {
		name   string
		ids    []uuid.UUID
		status int
	}{
		{"alice", []uuid.UUID{w.ids["bob"], w.ids["bob"]}, 422},
		{"alice", []uuid.UUID{w.ids["bob"], w.ids["walt"]}, 422},
		{"wanda", []uuid.UUID{w.ids["bob"]}, 403},
		{"olga", []uuid.UUID{w.ids["bob"]}, 404},
	} {
		raw := w.rest(t, tc.name, http.MethodPatch, path, `{"add_assignee_ids":`+idArray(tc.ids...)+`}`, tc.status)
		_, err := w.port.PatchIssue(w.as(t, tc.name), w.scope(t, tc.name, "W.update"), id, mcp.WorkPatch{AddAssigneeIDs: &tc.ids})
		sameIssueRefusal(t, raw, err)
	}
	_, err := w.port.ReadByKey(w.as(t, "olga"), w.scope(t, "olga", "R.issue"), "acme", "WEB-1")
	sameIssueRefusal(t, w.rest(t, "olga", http.MethodGet, "workspaces/acme/issues/WEB-1", "", 404), err)
	for _, tc := range []struct {
		name, text string
		status     int
	}{
		{"alice", "   ", 422}, {"olga", "ok", 404},
	} {
		raw := w.rest(t, tc.name, http.MethodPost, path+"/comments", `{"comment_html":"<p>`+tc.text+`</p>"}`, tc.status)
		_, err := w.port.PostComment(w.as(t, tc.name), w.scope(t, tc.name, "D.add"), id, tc.text)
		sameIssueRefusal(t, raw, err)
	}
	patch := mcp.WorkPatch{AddAssigneeIDs: &[]uuid.UUID{w.ids["bob"]}}
	for _, scope := range []mcp.WorkScope{
		{WorkspaceID: w.acme, ProjectID: w.web, OwnOnly: true},
		{WorkspaceID: w.acme, ProjectID: uuid.NewV7()},
		{WorkspaceID: uuid.NewV7(), ProjectID: w.web},
		{WorkspaceID: w.acme},
	} {
		ctx := w.as(t, "bob")
		decide := func(right string) mcp.WorkScope {
			scoped := w.scope(t, "bob", right)
			scoped.WorkspaceID, scoped.ProjectID, scoped.OwnOnly = scope.WorkspaceID, scope.ProjectID, scope.OwnOnly
			return scoped
		}
		_, read := w.port.ReadByKey(ctx, decide("R.issue"), "acme", "WEB-1")
		_, update := w.port.PatchIssue(ctx, decide("W.update"), id, patch)
		_, comment := w.port.PostComment(ctx, decide("D.add"), id, "forbidden")
		for _, err := range []error{read, update, comment} {
			e, ok := errors.AsType[*shared.Error](err)
			if !ok || e.Kind != shared.KindNotFound {
				t.Fatalf("escaped scope %+v: %v", scope, err)
			}
		}
	}
	w.makeMember(t, "walt", w.web, shared.RoleGuest)
	_, err = w.port.ReadByKey(w.as(t, "walt"), w.scope(t, "walt", "R.issue"), "acme", "WEB-1")
	sameIssueRefusal(t, w.rest(t, "walt", http.MethodGet, "workspaces/acme/issues/WEB-1", "", 404), err)
	if len(w.events) != 0 || !maps.Equal(rows, itemRows(t, w.issueWorld, id)) {
		t.Fatal("refusal wrote data", w.events)
	}
	w.fail = errors.New("last subscriber failed")
	result, err := w.port.PatchIssue(w.as(t, "bob"), w.scope(t, "bob", "W.update"), id, patch)
	if !errors.Is(err, w.fail) || !reflect.DeepEqual(result, mcp.WorkResult{}) {
		t.Fatal(result, err)
	}
	note, err := w.port.PostComment(w.as(t, "bob"), w.scope(t, "bob", "D.add"), id, "rolled back")
	if !errors.Is(err, w.fail) || note != (mcp.NoteResult{}) {
		t.Fatal(note, err)
	}
	if !slices.Equal(w.events, []string{"issue.updated", "issue.comment_created"}) || !maps.Equal(rows, itemRows(t, w.issueWorld, id)) {
		t.Fatal("write escaped rollback", w.events)
	}
}

func TestMCPIssueExactKeyIsIndependentOfHiddenProjects(t *testing.T) {
	t.Parallel()
	w := newMCPIssueWorld(t)
	dotted := createdProject(t, w.contract, w.base, w.tokens["alice"], "acme", "Dotted", "İ")
	w.makeMember(t, "bob", dotted, shared.RoleMember)
	id := w.newWorkItemIn(t, dotted, `{"name":"visible"}`)
	now := time.Now()
	const origin = "https://nerve.test"
	b := mcp.Binding{User: w.ids["bob"], Workspace: w.acme, Grant: uuid.New(), Connection: uuid.New(), Version: 1, Resource: origin + "/api/mcp", Issuer: origin, Client: "fixture"}
	k := mcp.Choices{"R.issue": true, "R.issue:issue": true}
	ps := []mcp.Limit{{Project: dotted, Epoch: 1, Keys: k}}
	auth := mcp.Authorization{
		Delegation: mcp.Delegation{Binding: b, ClientKeys: k, Epoch: 1, Projects: ps, Expires: now.Add(time.Minute)},
		Current:    mcp.Current{Binding: b, Epoch: 1, Projects: ps, Active: true},
	}
	scope, err := auth.Target(w.as(t, "bob"), dotted, "R.issue", now)
	if err != nil {
		t.Fatal(err)
	}
	check := func(status int) {
		checkSearchIDs(t, searchExecute(t, w.issueWorld, "bob", map[string][]string{"q": {"I-1"}}), id)
		for _, key := range []string{"I-1", "İ-1"} {
			parsed := (mcp.Contracts{}).IssueKey(origin, "acme", origin+"/acme/browse/"+key)
			got, err := w.port.ReadByKey(w.as(t, "bob"), scope, "acme", parsed)
			if key == "İ-1" && (err != nil || got.ID != id) || key == "I-1" && err == nil {
				t.Fatal("unexpected link resolution", key, got, err)
			}
		}
		const path = "workspaces/acme/issues/I-1"
		w.rest(t, "bob", http.MethodGet, path, "", status)
		_, err := w.port.ReadByKey(w.as(t, "bob"), scope, "acme", "I-1")
		sameIssueRefusal(t, w.rest(t, "bob", http.MethodGet, "workspaces/acme/issues/MISSING-1", "", 404), err)
		got, err := w.port.ReadByKey(w.as(t, "bob"), scope, "acme", "İ-1")
		if err != nil || got.ID != id {
			t.Fatal(got, err)
		}
	}
	check(200)
	hidden := createdProjectFrom(t, w.contract, w.base, w.tokens["alice"], "acme", `{"name":"Hidden","identifier":"I","network":0}`)
	w.newWorkItemIn(t, hidden, `{"name":"secret"}`)
	check(404)
	w.send(t, "alice", http.MethodDelete, "/api/v0/projects/"+hidden.String(), "", 204)
	check(200)
}

// The HTTP detail contains the body. Activity references, including the
// old parent, have their own visibility rules. Neither belongs in a summary.
func TestMCPIssueSummaryCannotExposeHiddenActivity(t *testing.T) {
	t.Parallel()
	w := newMCPIssueWorld(t)
	w.adminGuest(t)
	id := w.newWorkItemBy(t, "walt", w.web, `{"name":"Own","description_html":"<p>PRIVATE</p>"}`)
	hidden := w.newWorkItemIn(t, w.web, `{"name":"Hidden parent"}`)
	path := "/api/v0/issues/" + id.String()
	w.send(t, "alice", http.MethodPatch, path, `{"parent_id":"`+hidden.String()+`"}`, 200)
	w.send(t, "alice", http.MethodPatch, path, `{"parent_id":null}`, 200)
	full := w.send(t, "alice", http.MethodGet, activitiesOf(id), "", 200)
	limited := w.send(t, "walt", http.MethodGet, activitiesOf(id), "", 200)
	if !strings.Contains(full, hidden.String()) || strings.Contains(limited, hidden.String()) {
		t.Fatal("invalid history fixture", full, limited)
	}
	raw := w.rest(t, "walt", http.MethodGet, "workspaces/acme/issues/WEB-1", "", 200)
	scope := w.scope(t, "walt", "R.issue")
	scope.OwnOnly = true
	got, err := w.port.ReadByKey(w.as(t, "walt"), scope, "acme", "WEB-1")
	if err != nil {
		t.Fatal(err)
	}
	checkWorkSummary(t, raw, got)
	printed, err := json.Marshal(got)
	if err != nil || strings.Contains(string(printed), hidden.String()) || strings.Contains(string(printed), "WEB-2") {
		t.Fatalf("exposed historical reference: %s %v", printed, err)
	}
}

func TestMCPIssueActualChangesAtOneClockTick(t *testing.T) {
	t.Parallel()
	w := newMCPIssueWorld(t)
	id := w.newWorkItemIn(t, w.web, `{"name":"Fix"}`)
	ctx := w.as(t, "alice")
	day := shared.DateOf(time.Date(2035, 3, 1, 0, 0, 0, 0, time.UTC))
	for _, p := range []mcp.WorkPatch{
		{TargetDate: &day}, {SetTargetDate: true, TargetDate: &shared.Date{}},
	} {
		if _, err := w.port.PatchIssue(ctx, w.scope(t, "alice", "W.update"), id, p); err == nil {
			t.Fatalf("ambiguous or invalid date accepted: %+v", p)
		}
	}
	priority := "urgent"
	p := mcp.WorkPatch{Priority: &priority, SetTargetDate: true, TargetDate: &day}
	set, err := w.port.PatchIssue(ctx, w.scope(t, "alice", "W.update"), id, p)
	if err != nil || !set.Changed || set.After.Priority != priority || set.After.TargetDate == nil || *set.After.TargetDate != day {
		t.Fatal(set, err)
	}
	cleared, err := w.port.PatchIssue(ctx, w.scope(t, "alice", "W.update"), id, mcp.WorkPatch{SetTargetDate: true})
	if err != nil || !cleared.Changed || !reflect.DeepEqual(cleared.Before, set.After) || cleared.After.TargetDate != nil ||
		!cleared.Before.UpdatedAt.Equal(cleared.After.UpdatedAt) || !slices.Equal(w.events, []string{"issue.updated", "issue.updated"}) {
		t.Fatal(cleared, err, w.events)
	}
}

func TestMCPIssueRejectsReusedAuthority(t *testing.T) {
	t.Parallel()
	w := newMCPIssueWorld(t)
	id := w.newWorkItemIn(t, w.web, `{"name":"same project"}`)
	ctx := w.as(t, "bob")
	read := w.scope(t, "bob", "R.issue")
	_, foreign := w.port.ReadByKey(w.as(t, "alice"), read, "acme", "WEB-1")
	_, missing := w.port.ReadByKey(ctx, mcp.WorkScope{WorkspaceID: w.acme, ProjectID: w.web}, "acme", "WEB-1")
	_, note := w.port.PostComment(ctx, read, id, "forged")
	high := "high"
	_, write := w.port.PatchIssue(ctx, read, id, mcp.WorkPatch{Priority: &high})
	if foreign == nil || missing == nil || note == nil || write == nil || len(w.events) > 0 {
		t.Fatal(foreign, missing, note, write, w.events)
	}
}
