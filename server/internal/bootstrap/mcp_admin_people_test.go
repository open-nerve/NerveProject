package bootstrap

import (
	"testing"
	"uuid"
)

func TestMCPAdminPeoplePurpose(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	d := e.delegateIssues(t, "alice", nil)
	q := memberQuery(t, d)
	for _, tc := range []struct {
		purpose, project string
		parent           uuid.UUID
	}{
		{"project_lead", "", q.Workspace}, {"existing_member", "workspace", uuid.Nil()}, {"existing_member", "WEB", e.world.web},
	} {
		args := planArgs{"purpose": tc.purpose, "query": "me"}
		if tc.project != "" {
			args["project"] = tc.project
		}
		a := d.tool(t, "find_people", args, "ok")
		v := a["candidates"].([]any)[0].(map[string]any)
		ref := v["ref"].(string)
		parent, id, ok := q.Resolve(tc.purpose, ref)
		if !ok || parent != tc.parent || id == uuid.Nil() || tc.purpose == "project_lead" && (id != q.User || a["project"] != nil) || v["email"] != nil {
			t.Fatal("person boundary", tc.purpose)
		}
		args["query"] = ref
		d.tool(t, "find_people", args, "ok")
		args["purpose"] = "assign"
		args["project"] = "WEB"
		d.tool(t, "find_people", args, "failed")
	}
}
