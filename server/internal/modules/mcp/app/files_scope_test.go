package app

import (
	"testing"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/mcp/domain"
)

func TestFileScopeChecksEveryProjectBeforeUsingAProjectlessDraft(t *testing.T) {
	t.Parallel()
	catalog := domain.AdminCatalog()
	for _, omit := range []string{"", "R.files", "R.files:parent", "B.get:draft"} {
		q := querySample(t)
		q.Catalog = catalog.Project(catalog.Choices(), false)
		q.Tool, q.AllProjects = "get_files", true
		q.Args = object{"include": "metadata", "parent": q.Ref("draft", uuid.Nil(), uuid.NewV7())}
		q.Projects[0].Keys = catalog.Choices()
		second := Project{ID: uuid.NewV7(), Identifier: "API", Keys: catalog.Choices()}
		delete(second.Keys, omit)
		q.Projects = append(q.Projects, second)
		bound, _, ok := q.Bind()
		if !ok {
			t.Fatal("first project must still permit metadata")
		}
		check := func(id uuid.UUID) bool {
			return bound.CoversTarget(id, "R.files", "B.get", "B.get:draft")
		}
		if !check(q.Projects[0].ID) || check(second.ID) != (omit == "") || check(uuid.Nil()) != (omit == "") {
			t.Errorf("unexpected file scope without %q: first=%t second=%t workspace=%t", omit, check(q.Projects[0].ID), check(second.ID), check(uuid.Nil()))
		}
		bound.AllProjects = false
		if check(uuid.Nil()) {
			t.Error("project-only grant allowed a projectless host")
		}
	}
	if (Query{AllProjects: true}).CoversTarget(uuid.Nil(), "R.files") {
		t.Error("an empty project set granted a workspace file")
	}
}
