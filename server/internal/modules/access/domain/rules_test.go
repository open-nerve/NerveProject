package domain_test

import (
	"maps"
	"regexp"
	"slices"
	"strings"
	"testing"

	"github.com/open-nerve/NerveProject/server/internal/modules/access/domain"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver/apitest"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// The rows of the rule table answer one of these, each identity by its name in
// workspaceIdentities or projectIdentities. Whoever does not see the
// workspace, or the project, is answered that it is not there; a role outside
// the three is allowed nothing.
var (
	everyMember = map[string]outcome{
		"admin": allowed, "member": allowed, "guest": allowed,
		"never a member": invisible, "removed": invisible, "workspace deleted": invisible, "role outside the three": forbidden}
	adminsAndMembers = but(everyMember, forbidden, "guest")
	admins           = but(adminsAndMembers, forbidden, "member")

	// whoeverSeesIt: a project is seen by its members, a workspace's admin,
	// and, when it is public, by the workspace's members too, not its guests.
	whoeverSeesIt = map[string]outcome{
		"PA": allowed, "PM": allowed, "PG": allowed, "WM demoted to PG": allowed, "PM+WA": allowed, "WA- private": allowed, "WM- public": allowed,
		"WM- private": invisible, "WG- public": invisible, "WG- private": invisible, "P-before": invisible, "P-before public": allowed, "X": invisible,
		"workspace role outside the three, public": invisible, "workspace role above the three, public": invisible,
		"project role outside the three": forbidden, "workspace role outside the three, project admin": forbidden}
	everyProjectMember      = but(whoeverSeesIt, forbidden, "WA- private", "WM- public", "P-before public")
	projectAdminsAndMembers = but(everyProjectMember, forbidden, "PG", "WM demoted to PG")
	projectAdmins           = but(projectAdminsAndMembers, forbidden, "PM")
)

// but is cells with the outcome o for ids.
func but(cells map[string]outcome, o outcome, ids ...string) map[string]outcome {
	cells = maps.Clone(cells)
	for _, id := range ids {
		cells[id] = o
	}
	return cells
}

// tableCells is every row of the rule table decided for every identity of
// M3 design 9.2, the matrix's cells without HTTP: a row deleted, widened or
// narrowed fails here, and so does a row added to the table without its
// cells here. A workspace-level row has a cell for each of
// workspaceIdentities, a project-level one for each of projectIdentities.
var tableCells = map[shared.Action]map[string]outcome{
	"issue_draft.write":            adminsAndMembers,
	"member_issue.list":            adminsAndMembers,
	"workspace.read":               everyMember,
	"workspace.update":             admins,
	"workspace.delete":             admins,
	"workspace.leave":              everyMember,
	"workspace_member.list":        everyMember,
	"workspace_member.update":      admins,
	"workspace_member.remove":      admins,
	"workspace_preferences.read":   everyMember,
	"workspace_preferences.update": everyMember,
	"workspace_invitation.list":    admins,
	"workspace_invitation.create":  admins,
	"workspace_invitation.update":  admins,
	"workspace_invitation.delete":  admins,
	"project.list":                 everyMember,
	"project.create":               adminsAndMembers,
	"project_identifier.check":     adminsAndMembers,
	"workspace_state.list":         everyMember,
	"workspace_label.list":         everyMember,
	"issue.search":                 everyMember,
	"notification.read":            everyMember,
	"notification.write":           everyMember,
	// As issue.search: every active member of the workspace counts the
	// pending work items of the intakes of the projects he sees (M7 P2b
	// spec 2.6).
	"intake.count": everyMember,
	// As issue.search: every active member of the workspace lists the work
	// items of the projects he sees in it (M7 P3a spec 2.3, R7).
	"workspace_issue.list": everyMember,
	// As issue_draft.write: the workspace's admins and members, not its
	// guests (M7 design 3.7, 3.10, P3b spec 2.2, R1).
	"workspace_view.read":   adminsAndMembers,
	"workspace_view.create": adminsAndMembers,
	"workspace_view.update": adminsAndMembers,
	"workspace_view.delete": adminsAndMembers,
	// As workspace_view.read: one's own favorites, the workspace's admins
	// and members, not its guests (M7 design 3.8, 3.10, P3c spec 2.2).
	"favorite.read":  adminsAndMembers,
	"favorite.write": adminsAndMembers,
	// As notification.read: one's own recent visits, every active member of
	// the workspace (M7 design 3.9, 3.10, P3d spec 2.2).
	"recent_visit.read":  everyMember,
	"recent_visit.write": everyMember,
	// As workspace.update: a workspace's webhooks, its admins alone (M8 design 3.10, M8 P2b spec §2.6).
	"webhook.read":  admins,
	"webhook.write": admins,

	// The project-level rows.
	"project.read":               whoeverSeesIt,
	"project.update":             projectAdmins,
	"project.archive":            projectAdmins,
	"project.unarchive":          projectAdmins,
	"project.delete":             projectAdmins,
	"project_preferences.read":   everyProjectMember,
	"project_preferences.update": everyProjectMember,
	"project_member.list":        everyProjectMember,
	"project_member.add":         projectAdmins,
	// As project.read: the guest's 403 is the use case's (M3 design 3.5).
	"project.join": whoeverSeesIt,
	// As project_member.add: the relative rules are the use case's (M3
	// design 3.5).
	"project_member.update": projectAdmins,
	// As project_member.update.
	"project_member.remove": projectAdmins,
	// As project_member.list: every active member of the project.
	"project.leave": everyProjectMember,
	// As project_member.list.
	"state.list": everyProjectMember,
	// As project.update: not the project's guests.
	"state.create":       projectAdmins,
	"state.update":       projectAdmins,
	"state.delete":       projectAdmins,
	"state.mark_default": projectAdmins,
	// As state.list.
	"label.list": everyProjectMember,
	// As state.create.
	"label.create": projectAdmins,
	"label.update": projectAdmins,
	"label.delete": projectAdmins,
	// The project's admins and members, not its guests (M4 design 3.4).
	"issue.create": projectAdminsAndMembers,
	// As project_member.list: every active member of the project, the guest
	// rule the issue module's (M4 design 3.4).
	"issue_comment.write":  everyProjectMember,
	"issue_reaction.write": everyProjectMember,
	"issue_comment.create": everyProjectMember,
	// Reading uses the same project roles as creating a comment.
	"issue.read": everyProjectMember,
	// As issue.create (M4 design 3.4).
	"issue_description_version.read": projectAdminsAndMembers,
	"issue.update":                   projectAdminsAndMembers,
	// As project.update for a caller who did not create the work item;
	// creatorCells has its creators' (M4 design 3.4).
	"issue.delete": projectAdmins,
	// As issue.create (M4 design 3.4).
	"issue.archive": projectAdminsAndMembers,
	// As issue.read: every active member of the project submits to its
	// intake, its guest too (M7 design 3.10).
	"intake.submit": everyProjectMember,
	// As state.create: the project's admins, and the workspace's admin who
	// is its active member (M7 design 3.10, 15 B).
	"intake.triage": projectAdmins,
	// As issue.read: every active member of the project reads its intake,
	// and changes a work item of it, its guest too; whose submission he
	// sees and changes, and what a guest changes, are the issue module's
	// (M7 design 3.10, P2b spec 2.3, 2.4).
	"intake.read":   everyProjectMember,
	"intake.update": everyProjectMember,
	// As issue.delete for a caller who did not submit the work item;
	// creatorCells has its submitters' (M7 design 3.10, P2b spec 2.5).
	"intake.delete": projectAdmins,
	// As issue.read: every active member of the project, the guest's
	// OwnOnly filtering the planning module's (M6 design 3.7).
	"cycle.read": everyProjectMember,
	// As issue.create: the project's admins and members, not its guests;
	// an OwnOnly grant's refusal is the planning module's (M6 design 3.7).
	"cycle.write": projectAdminsAndMembers,
	// As issue.delete: the project's admins; creatorCells has its creators'
	// (M6 design 3.7).
	"cycle.delete": projectAdmins,
	// As cycle.read: every active member of the project reads and changes
	// his own display settings on a cycle's page, the guest and an OwnOnly
	// grant too (M6 P3b spec 2.3, R6).
	"cycle.preferences": everyProjectMember,
	// As cycle.read: every active member of the project reads modules, the
	// guest's OwnOnly filtering the planning module's (M6 design 3.7).
	"module.read": everyProjectMember,
	// As cycle.write: the project's admins and members, not its guests; an
	// OwnOnly grant's refusal is the planning module's (M6 design 3.7).
	"module.write": projectAdminsAndMembers,
	// As cycle.delete: the project's admins; creatorCells has its creators'
	// (M6 design 3.7).
	"module.delete": projectAdmins,
	// As cycle.preferences, on a module's page.
	"module.preferences": everyProjectMember,
	// As cycle.read: every active member of the project reads its views,
	// the guest's OwnOnly filtering the navigation module's (M7 P3b spec
	// 2.2).
	"view.read": everyProjectMember,
	// As cycle.write: the project's admins and members, not its guests;
	// the owner's and the admin's relative rules and the toggle are the
	// navigation module's (M7 P3b spec 2.2).
	"view.create": projectAdminsAndMembers,
	"view.update": projectAdminsAndMembers,
	"view.delete": projectAdminsAndMembers,
}

// creatorCells is every row with AllowCreator decided for every identity of
// projectIdentities who created the target work item (M4 design 3.4): the
// project's member who created it is allowed too, and no one else whom
// tableCells refuses: not the project's guest who created it (WM demoted to
// PG among them), not a creator who is not an active member of the project,
// and not a project role outside the three.
var creatorCells = map[shared.Action]map[string]outcome{
	"issue.delete":  projectAdminsAndMembers,
	"cycle.delete":  projectAdminsAndMembers,
	"module.delete": projectAdminsAndMembers,
	"intake.delete": projectAdminsAndMembers,
}

// cells decides rule for each identity of its level, who created the target
// work item when creator is true.
func cells(t *testing.T, rule domain.Rule, creator bool) map[string]outcome {
	t.Helper()
	out := map[string]outcome{}
	if rule.Level == domain.LevelWorkspace {
		for _, id := range workspaceIdentities {
			_, err := domain.Decide(rule, domain.Facts{Workspace: id.ws, Creator: creator})
			out[id.name] = outcomeOf(t, err)
		}
		return out
	}
	for _, id := range projectIdentities {
		_, err := domain.Decide(rule, domain.Facts{Workspace: id.ws, Project: &domain.Project{Public: id.public, Member: id.member},
			Creator: creator})
		out[id.name] = outcomeOf(t, err)
	}
	return out
}

// checkCells fails t for each identity that what decides otherwise than want
// has it, or that only one of the two has.
func checkCells(t *testing.T, what string, got, want map[string]outcome) {
	t.Helper()
	for _, id := range slices.Sorted(maps.Keys(got)) {
		if w, has := want[id]; !has || got[id] != w {
			t.Errorf("%s: %s is %s, want %s", what, id, got[id], w)
		}
	}
	for id := range want {
		if _, has := got[id]; !has {
			t.Errorf("%s: its cells have %s, no identity of its level", what, id)
		}
	}
}

// Each row decides its cells for a caller who did not create the target
// work item, and for one who did: a row with AllowCreator its creatorCells,
// any other the same cells, the creator counting for nothing.
func TestEveryRuleDecidesItsCells(t *testing.T) {
	if got, want := domain.RuleKeys(), slices.Sorted(maps.Keys(tableCells)); !slices.Equal(got, want) {
		t.Fatalf("the rule table has rows %q; the cells here are for %q", got, want)
	}
	for _, action := range domain.RuleKeys() {
		t.Run(string(action), func(t *testing.T) {
			rule, ok := domain.RuleFor(action)
			if !ok {
				t.Fatalf("RuleFor(%q) found no row, though RuleKeys lists it", action)
			}
			checkCells(t, string(action), cells(t, rule, false), tableCells[action])
			want, byCreator := creatorCells[action]
			if !byCreator {
				want = tableCells[action]
			}
			if byCreator != rule.AllowCreator {
				t.Errorf("AllowCreator %t, and creatorCells has a row for it %t", rule.AllowCreator, byCreator)
			}
			checkCells(t, string(action)+" for the target's creator", cells(t, rule, true), want)
		})
	}
}

// Asking whether an identifier is free is for whoever may create a project
// with it (spec §3 item 13): the two rows are one rule, the roles as a set.
func TestTheIdentifierCheckIsCreatesRule(t *testing.T) {
	check, okCheck := domain.RuleFor("project_identifier.check")
	create, okCreate := domain.RuleFor("project.create")
	if !okCheck || !okCreate || check.Level != create.Level ||
		!slices.Equal(slices.Sorted(slices.Values(check.Roles)), slices.Sorted(slices.Values(create.Roles))) {
		t.Errorf("project_identifier.check = %+v, %v; want project.create's %+v, %v", check, okCheck, create, okCreate)
	}
}

// RuleFor hands out a copy: a caller that writes to the row's roles changes
// no later decision.
func TestRuleForReturnsACopy(t *testing.T) {
	for _, action := range domain.RuleKeys() {
		rule, _ := domain.RuleFor(action)
		want := slices.Clone(rule.Roles)
		for i := range rule.Roles {
			rule.Roles[i] = 10
		}
		if again, _ := domain.RuleFor(action); !slices.Equal(again.Roles, want) {
			t.Errorf("RuleFor(%q) after a caller's write: roles %v, want %v", action, again.Roles, want)
		}
	}
}

// An action the table has no row for is found by no lookup: the Authorizer
// refuses it.
func TestAnActionWithoutARowHasNoRule(t *testing.T) {
	for _, action := range []shared.Action{"", "no.such.action", "WORKSPACE.READ", "workspace.read "} {
		if rule, ok := domain.RuleFor(action); ok {
			t.Errorf("RuleFor(%q) = %+v, want none", action, rule)
		}
	}
}

// The actions are nerve's own names for what a role may do: the contract
// says who may in words, for its readers find no such name in it.
func TestTheContractNamesNoAction(t *testing.T) {
	var actions []string
	for action := range tableCells {
		actions = append(actions, regexp.QuoteMeta(string(action)))
	}
	named := regexp.MustCompile(`\b(?:` + strings.Join(actions, "|") + `)\b`)
	texts := apitest.Load(t).Texts(t)
	for _, where := range slices.Sorted(maps.Keys(texts)) {
		if action := named.FindString(texts[where]); action != "" {
			t.Errorf("%s names the action %q; say who may", where, action)
		}
	}
}
