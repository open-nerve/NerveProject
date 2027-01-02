package app

import (
	"maps"
	"slices"
	"strings"
	"testing"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/mcp/domain"
)

func checkChoiceCard(t *testing.T, q Query, tool string, want bool) {
	t.Helper()
	at := slices.IndexFunc(q.Catalog, func(c domain.Tool) bool { return c.Name == tool })
	if at < 0 {
		t.Fatal("missing tool", tool)
	}
	cursor := ""
	if at > 0 {
		cursor = q.Cursor("tools", at)
	}
	page, _, ok := q.Cards(cursor, 1)
	if !ok || len(page) != 1 || page[0]["name"] != tool {
		t.Fatal("wrong page", tool)
	}
	schema := page[0]["inputSchema"].(object)
	_, present := schemaAt(schema, "properties")["choice_ref"]
	valid := validateCardSchema(t, schema, object{"choice_ref": "ch_example"}) == nil
	if present != want || valid != want {
		t.Errorf("%s choice_ref offered=%v, accepted=%v, want %v", tool, present, valid, want)
	}
}

func TestChoiceCardRequiresMatchingReadInWritingProject(t *testing.T) {
	c := domain.Released()
	for _, tc := range []struct {
		tool, field, read, write string
	}{
		{"create_issue", "W.create:state", "R.states:include", "W.state"},
		{"update_issue", "W.update:changes.labels_add", "R.labels:project", "W.labels"},
		{"batch_update_issues", "W.batch:changes.modules_remove", "R.module:kind", "W.update:changes.modules_remove"},
		{"split_issue", "W.children:new_children.cycle", "R.cycle:project", "W.create:cycle"},
		{"submit_intake", "W.submit:assignees", "R.assign:purpose", "W.assign"},
		{"edit_intake", "W.edit_intake:changes.assignees_remove", "R.assign:query", "W.assign"},
		{"triage_intake", "T.accept:after_accept.labels_replace", "R.labels", "T.accept:revision"},
		{"discuss_issue", "D.add:mentions", "R.mention:query", "D.mention"},
		{"manage_drafts", "B.create:fields.state", "R.states:project", "B.create:action"},
		{"manage_drafts", "B.update:changes.modules", "R.module", "B.update:revision"},
	} {
		t.Run(tc.field, func(t *testing.T) {
			keys := c.Choices()
			// Keep one selectable field on this branch. Leave unrelated
			// dictionaries and the embedded command's permissions intact.
			right, _, _ := strings.Cut(tc.field, ":")
			switch right {
			case "B.create":
				delete(keys, "B.update")
			case "B.update":
				delete(keys, "B.create")
			}
			for key := range keys {
				if key == tc.field || !strings.HasPrefix(key, right+":") {
					continue
				}
				field, _, _ := strings.Cut(key[strings.LastIndexAny(key, ":.")+1:], "_")
				switch field {
				case "cycle", "modules", "labels", "assignees", "state", "mentions":
					delete(keys, key)
				}
			}
			q := querySample(t)
			q.Catalog = c.Project(keys, false)
			writer, reader := maps.Clone(keys), maps.Clone(keys)
			delete(writer, tc.read)
			delete(reader, tc.write)
			q.Projects[0].Keys = writer
			q.Projects = append(q.Projects, Project{ID: uuid.NewV7(), Identifier: "OPS", Keys: reader})
			checkChoiceCard(t, q, tc.tool, false)
			reader[tc.write] = true
			checkChoiceCard(t, q, tc.tool, true)
		})
	}
}

func TestChoiceCardHonorsDailyReadCatalog(t *testing.T) {
	c := domain.Released()
	q := querySample(t)
	keys := c.Choices()
	delete(keys, "W.assign")
	delete(keys, "W.schedule")
	q.Projects[0].Keys = keys
	q.Catalog = c.Project(keys, true)
	checkChoiceCard(t, q, "create_issue", false)
	q.Catalog = c.Project(keys, false)
	checkChoiceCard(t, q, "create_issue", true)
	keys["W.schedule"] = true
	q.Catalog = c.Project(keys, true)
	checkChoiceCard(t, q, "create_issue", true)
}

func TestChoiceCardRequiresDraftProject(t *testing.T) {
	c := domain.Released()
	q := querySample(t)
	keys := c.Choices()
	delete(keys, "B.update")
	delete(keys, "B.create:project")
	delete(keys, "B.create:fields.project")
	q.Projects[0].Keys = keys
	q.Catalog = c.Project(keys, false)
	checkChoiceCard(t, q, "manage_drafts", false)
	keys["B.create:fields.project"] = true
	q.Catalog = c.Project(keys, false)
	checkChoiceCard(t, q, "manage_drafts", true)
	q.Projects = nil
	checkChoiceCard(t, q, "manage_drafts", false)
}
