package app

import (
	"context"
	"strings"
	"testing"
	"time"

	"github.com/open-nerve/NerveProject/server/internal/modules/mcp/domain"
)

func TestGuidanceMapsActionsToTheirAuthorizedParent(t *testing.T) {
	q := adminCardQuery(t)
	c := domain.Released()
	keys := c.Choices()
	for _, key := range []string{"W.edit_link", "W.delete_link", "P.link", "P.edit_link"} {
		delete(keys, key)
	}
	q.Catalog = c.Project(keys, false)
	cards := adminCards(t, q)
	hint := cards["manage_web_links"]["description"].(string)
	for _, want := range []string{"工作项编号时 action=add", "模块引用时 action=delete", "验证并批准"} {
		if !strings.Contains(hint, want) {
			t.Errorf("mixed targets missing %s in %s", want, hint)
		}
	}
	if !strings.Contains(cards["get_operation"]["description"].(string), "written") {
		t.Error("receipt query must distinguish a previous commit from a new write")
	}
}

func TestPreparedReceiptUsesEarlierApprovalDeadline(t *testing.T) {
	q := querySample(t)
	q.Tool = "update_issue"
	limit := domain.Limit{Project: q.Projects[0].ID, Epoch: 1, Keys: domain.Choices{"W.update": true}}
	q.Current.Projects = []domain.Limit{limit}
	r, err := q.freeze(OperationPlan{Approval: true, Steps: []PlannedStep{{Limits: []domain.Limit{limit}}}}, q.Box, "task-47")
	if err != nil {
		t.Fatal(err)
	}
	r.Status = "prepared"
	r.Approval = &OperationApproval{UserID: q.User, ApprovedAt: q.Now, ExpiresAt: q.Now.Add(time.Minute)}
	e := OperationEngine{Vault: q.Box, Now: func() time.Time { return q.Now }, CheckApproval: func(context.Context, OperationApproval) error { return nil }}
	a := e.report(t.Context(), q, r, true, false)
	if a.Data["expires_at"] != r.Approval.ExpiresAt.UTC().Format(time.RFC3339) || a.Next == nil || a.Next.Tool != "continue_operation" {
		t.Errorf("incorrect effective approval deadline for %s", a.Status)
	}
}

func TestTemporaryGrantCapsPreparedPlan(t *testing.T) {
	q := querySample(t)
	q.Tool = "update_issue"
	q.Expires = q.Now.Add(time.Minute)
	q.GrantExpiresAt = q.Expires
	plan := OperationPlan{Steps: []PlannedStep{{}}}
	short, err := q.freeze(plan, q.Box, "")
	if err != nil || !short.ExpiresAt.Equal(q.GrantExpiresAt) {
		t.Error("temporary plan outlived grant")
	}
	q.Persistent = true
	q.GrantExpiresAt = q.Now.Add(7 * 24 * time.Hour)
	renewable, err := q.freeze(plan, q.Box, "")
	if err != nil || !renewable.ExpiresAt.Equal(q.Now.Add(10*time.Minute)) {
		t.Error("renewable plan incorrectly tied to access expiry")
	}
}

func TestProjectedGuidanceKeepsActionsAndExamplesAligned(t *testing.T) {
	q := adminCardQuery(t)
	live := domain.Released()
	keys := live.Choices()
	for _, key := range []string{"D.add", "W.delete", "W.priority"} {
		delete(keys, key)
	}
	q.Catalog = live.Project(keys, false)
	cards := adminCards(t, q)
	for tool, word := range map[string]string{"update_issue": "留言", "archive_or_delete_issue": "删除"} {
		card := cards[tool]
		if strings.Contains(card["title"].(string)+card["description"].(string), word) {
			t.Errorf("%s advertises %s", tool, word)
		}
	}
	if rows, _ := cards["batch_update_issues"]["inputSchema"].(object)["examples"].([]object); len(rows) == 0 {
		t.Error("batch card lost every example when priority unavailable")
	}
	q.Catalog = live.Project(live.Choices(), true)
	daily := adminCards(t, q)["discuss_issue"]
	if d := daily["description"].(string); strings.Contains(d, "编辑") || !strings.Contains(d, "add") {
		t.Errorf("daily comment guidance: %s", d)
	}
}
func TestCardHintsDescribeActualEffects(t *testing.T) {
	q := adminCardQuery(t)
	cards := adminCards(t, q)
	for _, name := range []string{"manage_web_links", "continue_operation"} {
		if cards[name]["annotations"].(object)["openWorldHint"] != true {
			t.Errorf("%s can queue an outbound request", name)
		}
	}
	if d := cards["manage_web_links"]["description"].(string); strings.Contains(d, "module_add") || !strings.Contains(d, "add") {
		t.Error("internal branch names confused with actions")
	}
	for _, name := range []string{"create_issue", "get_operation"} {
		s := cards[name]["inputSchema"].(object)
		if s["properties"].(object)["request_key"].(object)["maxLength"] != 64 {
			t.Errorf("%s missing request key limit", name)
		}
	}
	if props := cards["continue_operation"]["inputSchema"].(object)["properties"].(object); len(props) != 1 || props["operation_ref"] == nil {
		t.Error("continuation should only take the operation reference")
	}
	lookup := cards["get_operation"]["inputSchema"].(object)["properties"].(object)["request_key"].(object)
	if hint := lookup["description"].(string); !strings.Contains(hint, "原写入") || strings.Contains(hint, "task-47") {
		t.Error("receipt lookup must point to the original key, never suggest a sample replacement")
	}
	for _, row := range cards["display_preferences"]["inputSchema"].(object)["examples"].([]object) {
		if raw, ok := row["revision"].(string); ok {
			if _, err := time.Parse(time.RFC3339Nano, raw); err == nil {
				t.Error("display revision isn't a timestamp")
			}
		}
	}
	props := cards["save_view"]["inputSchema"].(object)["properties"].(object)
	for _, m := range []object{props, props["changes"].(object)["properties"].(object)} {
		f := m["filters"].(object)["properties"].(object)
		if f["archived"] != nil || f["completed"] != nil {
			t.Error("unpersistable filter offered")
		}
	}
}

func TestInvalidArgumentsOfferOnlySafeProjectedCorrections(t *testing.T) {
	q := adminCardQuery(t)
	for _, tc := range []struct {
		tool string
		args object
		want string
	}{
		{"update_issue", object{"issue": "WEB-42", "changes": object{"priority": "high"}, "request_key": "private token"}, "request_key"},
		{"find_issues", object{"query": "private token", "filters": object{"open": true}}, "query"},
		{"find_issues", object{"filters": object{"open": false}}, "true"},
		{"get_operation", object{"operation_ref": "private token", "tool": "update_issue", "request_key": "task-42"}, "二选一"},
		{"split_issue", object{"parent": "WEB-42", "new_children": []any{object{"title": "private token"}}, "existing_children": []any{"WEB-43"}}, "二选一"},
	} {
		q.Tool, q.Args = tc.tool, tc.args
		if h := q.ArgumentHint(); !strings.Contains(h, tc.want) || strings.Contains(h, "private token") {
			t.Errorf("%s expected %s in safe feedback, got %q", tc.tool, tc.want, h)
		}
	}
	live := domain.Released()
	keys := live.Choices()
	delete(keys, "C.key")
	q.Catalog = live.Project(keys, false)
	q.Tool, q.Args = "get_operation", object{"operation_ref": "private token", "request_key": "task-42"}
	if h := q.ArgumentHint(); h != "" {
		t.Errorf("offered a non-granted alternative: %s", h)
	}
}
func TestMissingOperationDoesNotSuggestAnotherWrite(t *testing.T) {
	q := querySample(t)
	q.Tool, q.Right, q.Args = "get_operation", "C.receipt", object{"operation_ref": "expired"}
	a := (OperationEngine{}).lookup(t.Context(), q, "")
	if a.Code != "not_found" || a.Written || a.Next != nil || !strings.Contains(a.Summary, "重发") {
		t.Errorf("missing operation must prevent replay: %s", a.Summary)
	}
}

func TestGuideExamplesRespectFullAndProjectedSchema(t *testing.T) {
	live := domain.Released()
	for _, mode := range []string{"full", "daily", "narrow"} {
		q := adminCardQuery(t)
		keys := live.Choices()
		if mode == "narrow" {
			for _, k := range []string{"D.add", "W.delete", "W.priority", "W.title", "R.cycle", "R.module", "R.assign", "R.files", "R.search", "X.description_replace"} {
				delete(keys, k)
			}
		}
		q.Catalog = live.Project(keys, mode == "daily")
		cards := adminCards(t, q)
		for _, tool := range q.Catalog {
			card := cards[tool.Name]
			if card["title"] == "" || card["description"] == "" {
				t.Errorf("%s missing identity", tool.Name)
			}
			s := card["inputSchema"].(object)
			examples, _ := s["examples"].([]object)
			if len(examples) == 0 {
				t.Errorf("%s %s has no example", mode, tool.Name)
			}
			for _, args := range examples {
				if err := validateCardSchema(t, s, args); err != nil {
					t.Errorf("%s %s invalid example: %v", mode, tool.Name, err)
				}
			}
		}
	}
}

// A generated field name used to pass the "non-empty" check even if it
// merely repeated the wire key (e.g. "assignees add").
func TestAllPublishedParametersExplainTheirUse(t *testing.T) {
	var visit func(string, object, object)
	visit = func(path string, s, inherited object) {
		props, _ := s["properties"].(object)
		for key, v := range props {
			field := v.(object)
			hint, _ := field["description"].(string)
			base, _ := inherited[key].(object)
			if _, own := field["description"]; !own {
				hint, _ = base["description"].(string)
			}
			if hint == "" || hint == strings.ReplaceAll(key, "_", " ") {
				t.Errorf("%s.%s has only a placeholder", path, key)
			}
			outer, _ := base["properties"].(object)
			visit(path+"."+key, field, outer)
		}
		if item, ok := s["items"].(object); ok {
			visit(path+"[]", item, nil)
		}
		if variants, ok := s["anyOf"].([]object); ok {
			for _, variant := range variants {
				visit(path, variant, props)
			}
		}
	}
	q := adminCardQuery(t)
	for name, card := range adminCards(t, q) {
		visit(name, card["inputSchema"].(object), nil)
	}
}
