package domain_test

import (
	"bytes"
	"encoding/json"
	"flag"
	"fmt"
	"maps"
	"os"
	"slices"
	"strings"
	"testing"

	"github.com/open-nerve/NerveProject/server/internal/modules/access/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

var updateAccessRules = flag.Bool("update-access-rules", false, "rewrite api/testdata/access-rules.json")

// accessRulesPath is api/testdata/access-rules.json, relative to this package.
const accessRulesPath = "../../../../../api/testdata/access-rules.json"

// accessRulesNote says on the file itself what it is and where it comes from.
const accessRulesNote = "Whom each action is allowed to, as nerve decides it from the caller's roles alone (20 admin, 15 member, 5 guest): " +
	"the web's access-rules.test.ts holds to it the web's own table of the actions its pages ask of, and says which actions it holds nothing to. Written by make gen-go from the rule table, never by hand. " +
	"workspace: the roles in the workspace. project: the pairs [role in the workspace, role in the project] of its members, " +
	"nobody else being allowed; project_creator: the same for who created the target, where that counts. " +
	"project_visible: allowed to whoever sees the project."

// accessRoles are the caller's roles, highest first.
var accessRoles = []shared.Role{shared.RoleAdmin, shared.RoleMember, shared.RoleGuest}

// The web decides by the caller's role what to offer him, by a table of its
// own of the actions its pages ask of. The rules are written out for its test
// to hold that table to: a changed rule fails here until the file is written
// anew, and then there until the web follows, but for the actions that test
// says it holds nothing to.
func TestAccessRulesFileIsTheRuleTable(t *testing.T) {
	// The callers each action is allowed to, by the section it is in.
	workspace, project, creator := map[shared.Action]any{}, map[shared.Action]any{}, map[shared.Action]any{}
	visible := []shared.Action{}
	for _, action := range domain.RuleKeys() {
		rule, _ := domain.RuleFor(action)
		switch rule.Level {
		case domain.LevelWorkspace:
			workspace[action] = workspaceCallers(t, rule)
		case domain.LevelProject:
			project[action] = projectCallers(t, rule, false)
			if rule.AllowCreator {
				creator[action] = projectCallers(t, rule, true)
			}
		case domain.LevelVisible:
			visible = append(visible, action)
		default:
			t.Errorf("%s is of level %d, which the file has no place for", action, rule.Level)
		}
	}
	rules := fmt.Appendf(nil, "{\n  \"description\": %s,\n  \"workspace\": %s,\n  \"project\": %s,\n  \"project_creator\": %s,\n  \"project_visible\": %s\n}\n",
		compact(t, accessRulesNote), rows(t, workspace), rows(t, project), rows(t, creator), compact(t, visible))
	if *updateAccessRules && !t.Failed() {
		if err := os.WriteFile(accessRulesPath, rules, 0o644); err != nil {
			t.Fatal(err)
		}
	}
	file, err := os.ReadFile(accessRulesPath)
	if err != nil {
		t.Fatal(err)
	}
	if !bytes.Equal(file, rules) {
		t.Errorf("%s is not what the rule table decides: run make gen. The table decides:\n%s", accessRulesPath, rules)
	}
}

// workspaceCallers are the roles in the workspace that rule allows.
func workspaceCallers(t *testing.T, rule domain.Rule) []shared.Role {
	t.Helper()
	var roles []shared.Role
	for _, role := range accessRoles {
		if mayAct(t, rule, domain.Facts{Workspace: domain.Membership{Active: true, Role: role}}) {
			roles = append(roles, role)
		}
	}
	return roles
}

// projectCallers are the project's members whom rule allows, as pairs of the
// role in the workspace and the role in the project.
func projectCallers(t *testing.T, rule domain.Rule, creator bool) [][2]shared.Role {
	t.Helper()
	var callers [][2]shared.Role
	for _, ws := range accessRoles {
		workspace := domain.Membership{Active: true, Role: ws}
		if mayAct(t, rule, domain.Facts{Workspace: workspace, Project: &domain.Project{Public: true}, Creator: creator}) {
			t.Errorf("a role %d of the workspace who is not the project's member is allowed: the file cannot say so", ws)
		}
		for _, p := range accessRoles {
			project := &domain.Project{Member: domain.Membership{Active: true, Role: p}}
			if mayAct(t, rule, domain.Facts{Workspace: workspace, Project: project, Creator: creator}) {
				callers = append(callers, [2]shared.Role{ws, p})
			}
		}
	}
	return callers
}

func mayAct(t *testing.T, rule domain.Rule, f domain.Facts) bool {
	t.Helper()
	_, err := domain.Decide(rule, f)
	return outcomeOf(t, err) == allowed
}

// rows writes a section, each action on a line of its own.
func rows(t *testing.T, section map[shared.Action]any) string {
	t.Helper()
	var lines []string
	for _, action := range slices.Sorted(maps.Keys(section)) {
		lines = append(lines, "    "+compact(t, action)+": "+compact(t, section[action]))
	}
	return "{\n" + strings.Join(lines, ",\n") + "\n  }"
}

// compact writes v on one line, a space after each comma of a list.
func compact(t *testing.T, v any) string {
	t.Helper()
	text, err := json.Marshal(v)
	if err != nil {
		t.Fatal(err)
	}
	if text[0] != '[' {
		return string(text)
	}
	return strings.ReplaceAll(string(text), ",", ", ")
}
