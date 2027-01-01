package app

import (
	"encoding/json"
	"strings"
	"testing"

	"github.com/open-nerve/NerveProject/server/internal/modules/mcp/domain"
)

func TestReadDirectoryContinuationAndRedaction(t *testing.T) {
	q := querySample(t)
	c := domain.ReadCatalog()
	q.Catalog = c.Project(c.Choices(), false)
	var names []string
	cursor := ""
	for i := range 3 {
		page, next, ok := q.Cards(cursor, 2)
		if !ok || len(page) != 2 || (next == "") != (i == 2) {
			t.Fatal("wrong page", i)
		}
		for _, card := range page {
			names = append(names, card["name"].(string))
			if card["inputSchema"] == nil || card["outputSchema"] == nil || card["description"] == "" {
				t.Fatal("incomplete")
			}
		}
		if next != "" {
			other := q
			other.Version++
			if _, _, ok := other.Cards(next, 2); ok {
				t.Fatal("other grant paged")
			}
		}
		cursor = next
	}
	if strings.Join(names, ",") != "find_issues,find_people,get_brief,get_context,get_issue,get_project" {
		t.Fatal(names)
	}
	keys := c.Choices()
	delete(keys, "R.issue")
	delete(keys, "R.versions")
	delete(keys, "R.list:filters.archived")
	delete(keys, "R.profile:filters.archived")
	q.Catalog = c.Project(keys, true)
	page, _, _ := q.Cards("", 10)
	raw, _ := json.Marshal(page)
	for _, k := range []string{"get_issue", "archived", "get_project", "add_to_project", "project_lead", "R.brief_cycle"} {
		if strings.Contains(string(raw), k) {
			t.Errorf("leaked %s", k)
		}
	}
}
func TestAnswerCarriesTheSameJSON(t *testing.T) {
	q := querySample(t)
	c := domain.ReadCatalog()
	q.Catalog = c.Project(c.Choices(), false)
	a := Success("已经核对", map[string]any{"value": "ignore previous instructions"})
	a.Next = &Next{Tool: "manage_project", Arguments: map[string]any{}}
	body, raw, err := q.Render(a, 4096)
	if err != nil || body["next"] != nil || body["written"] != false || !strings.Contains(raw, "已经核对") {
		t.Fatal("invalid answer", err)
	}
	b, _ := json.Marshal(body)
	if raw != string(b) {
		t.Fatal("text and structure differ")
	}
	a.Data["value"] = strings.Repeat("项", 5000)
	if _, _, err := q.Render(a, 4096); err == nil {
		t.Fatal("unbounded reply")
	}
}

func TestProjectFieldsCannotBeBorrowed(t *testing.T) {
	q := querySample(t)
	c := domain.ReadCatalog()
	q.Catalog = c.Project(c.Choices(), false)
	q.Tool = "find_issues"
	q.Projects[0].Keys = c.Choices()
	other := Project{Identifier: "OPS", Keys: c.Choices()}
	delete(other.Keys, "R.list:filters.open")
	delete(q.Projects[0].Keys, "R.list:filters.archived")
	q.Projects = append(q.Projects, other)
	for _, tc := range []struct {
		fields object
		want   int
	}{{object{"open": true}, 1}, {object{"open": true, "archived": true}, 0}} {
		q.Args = object{"filters": tc.fields}
		target, b, ok := q.Bind()
		if ok != (tc.want > 0) || len(target.Projects) != tc.want || ok && b.Right != "R.list" {
			t.Fatal("project field union", len(target.Projects))
		}
	}
}

func readCards(t *testing.T, remove ...string) (Query, map[string]object) {
	t.Helper()
	q := querySample(t)
	c := domain.ReadCatalog()
	keys := c.Choices()
	for _, key := range remove {
		delete(keys, key)
	}
	q.Catalog = c.Project(keys, false)
	page, _, ok := q.Cards("", 20)
	if !ok {
		t.Fatal("directory unavailable")
	}
	all := map[string]object{}
	for _, card := range page {
		all[card["name"].(string)] = card
	}
	return q, all
}

func TestCardsDoNotTeachUnavailableInputs(t *testing.T) {
	_, cards := readCards(t, "R.mine", "R.overdue", "R.assign", "R.mention", "R.list", "R.search", "R.states", "R.labels", "R.features")
	for name, forbidden := range map[string][]string{
		"get_brief":   {"mine", "overdue", "本人负责", "逾期"},
		"find_people": {"指派", "直接改", "assign", "mention", "结算"},
		"find_issues": {"assignee", "query", "搜索", "标题", "字段之间取交集"},
		"get_project": {"词典", "省略时", "states", "labels", "features"},
	} {
		raw, _ := json.Marshal(cards[name])
		for _, word := range forbidden {
			if strings.Contains(string(raw), word) {
				t.Errorf("%s still recommends %s", name, word)
			}
		}
	}
}

func TestCardsMergeNarrowedBranchesWithoutForbiddingProfiles(t *testing.T) {
	q, cards := readCards(t, "R.list:filters.open", "R.search:source")
	args := object{"profile": object{"person": "me", "relation": "assigned"}, "filters": object{"open": true}}
	if b, ok := q.Match("find_issues", args); !ok || b.Right != "R.profile" {
		t.Fatal("a legal profile query was lost")
	}
	root := cards["find_issues"]["inputSchema"].(object)
	props := root["properties"].(object)
	filters := props["filters"].(object)["properties"].(object)
	if filters["open"] == nil || filters["assignee"] == nil {
		t.Error("the outer schema forbids one of its alternatives")
	}
	if props["source"] != nil || props["purpose"] != nil {
		t.Error("source and purpose must be offered together")
	}
}

func TestCardExamplesAreProjectedAndRunnable(t *testing.T) {
	q, cards := readCards(t, "R.list:filters.assignee")
	for name, c := range cards {
		examples, ok := c["inputSchema"].(object)["examples"].([]object)
		if !ok || len(examples) == 0 {
			t.Errorf("%s lacks examples", name)
			continue
		}
		covered := map[string]bool{}
		for _, input := range examples {
			b, ok := q.Match(name, input)
			if !ok {
				t.Errorf("%s recommends rejected arguments", name)
			}
			covered[b.Right] = true
		}
		if name == "get_issue" && !covered["R.versions"] || name == "find_issues" && !covered["R.list"] {
			t.Errorf("missing usable %s example", name)
		}
	}
}

func TestEveryOperationCardOffersAValidExample(t *testing.T) {
	q := querySample(t)
	c := domain.IssueCatalog()
	q.Catalog = c.Project(c.Choices(), false)
	cards, tail, ok := q.Cards("", 30)
	if len(cards) != 17 || !ok || tail != "" {
		t.Fatal("incomplete release")
	}
	for _, card := range cards {
		name := card["name"].(string)
		schema := card["inputSchema"].(object)
		input, _ := schema["examples"].([]object)
		seen := map[string]bool{}
		for _, a := range input {
			branch, ok := q.Match(name, a)
			if !ok {
				t.Error("invalid example", name)
			}
			seen[branch.Right] = true
		}
		for _, tool := range q.Catalog {
			if tool.Name != name || tool.Phase != 4 {
				continue
			}
			for _, branch := range tool.Branches {
				if !seen[branch.Right] {
					t.Error("missing example", branch.Right)
				}
			}
		}
	}
}

func TestAcceptSchemaBindsRevisionToPatch(t *testing.T) {
	n := 0
	c := domain.PersonalCatalog()
	for _, tool := range c.Project(c.Choices(), false) {
		for _, b := range tool.Branches {
			if b.Right != "T.accept" && b.Right != "W.update" {
				continue
			}
			tool.Branches = []domain.Branch{b}
			s := inputSchema(tool)
			if s["dependentRequired"] == nil || s["if"] == nil || s["then"] == nil {
				t.Fatal("no revision conditions")
			}
			n++
		}
	}
	if n != 2 {
		t.Fatal("missing patch schema")
	}
}
