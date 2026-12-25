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

// tableCells is every row of the rule table decided for every identity of
// M3 design 9.2, the matrix's cells without HTTP: a row deleted, widened or
// narrowed fails here, and so does a row added to the table without its
// cells here. A workspace-level row has a cell per workspaceIdentities, a
// project-level one per projectIdentities.
var tableCells = map[shared.Action][]outcome{
	"issue_draft.write": {allowed, allowed, forbidden, invisible, invisible, invisible, forbidden},
	"member_issue.list": {allowed, allowed, forbidden, invisible, invisible, invisible, forbidden},
	// admin, member, guest, never a member, removed, workspace deleted, a role outside the three
	"workspace.read":               {allowed, allowed, allowed, invisible, invisible, invisible, forbidden},
	"workspace.update":             {allowed, forbidden, forbidden, invisible, invisible, invisible, forbidden},
	"workspace.delete":             {allowed, forbidden, forbidden, invisible, invisible, invisible, forbidden},
	"workspace.leave":              {allowed, allowed, allowed, invisible, invisible, invisible, forbidden},
	"workspace_member.list":        {allowed, allowed, allowed, invisible, invisible, invisible, forbidden},
	"workspace_member.update":      {allowed, forbidden, forbidden, invisible, invisible, invisible, forbidden},
	"workspace_member.remove":      {allowed, forbidden, forbidden, invisible, invisible, invisible, forbidden},
	"workspace_preferences.read":   {allowed, allowed, allowed, invisible, invisible, invisible, forbidden},
	"workspace_preferences.update": {allowed, allowed, allowed, invisible, invisible, invisible, forbidden},
	"workspace_invitation.list":    {allowed, forbidden, forbidden, invisible, invisible, invisible, forbidden},
	"workspace_invitation.create":  {allowed, forbidden, forbidden, invisible, invisible, invisible, forbidden},
	"workspace_invitation.update":  {allowed, forbidden, forbidden, invisible, invisible, invisible, forbidden},
	"workspace_invitation.delete":  {allowed, forbidden, forbidden, invisible, invisible, invisible, forbidden},
	"project.list":                 {allowed, allowed, allowed, invisible, invisible, invisible, forbidden},
	"project.create":               {allowed, allowed, forbidden, invisible, invisible, invisible, forbidden},
	"project_identifier.check":     {allowed, allowed, forbidden, invisible, invisible, invisible, forbidden},
	"workspace_state.list":         {allowed, allowed, allowed, invisible, invisible, invisible, forbidden},
	"workspace_label.list":         {allowed, allowed, allowed, invisible, invisible, invisible, forbidden},
	"issue.search":                 {allowed, allowed, allowed, invisible, invisible, invisible, forbidden},
	"notification.read":            {allowed, allowed, allowed, invisible, invisible, invisible, forbidden},
	"notification.write":           {allowed, allowed, allowed, invisible, invisible, invisible, forbidden},
	// As issue.search: every active member of the workspace counts the
	// pending work items of the intakes of the projects he sees (M7 P2b
	// spec 2.6).
	"intake.count": {allowed, allowed, allowed, invisible, invisible, invisible, forbidden},
	// As issue.search: every active member of the workspace lists the work
	// items of the projects he sees in it (M7 P3a spec 2.3, R7).
	"workspace_issue.list": {allowed, allowed, allowed, invisible, invisible, invisible, forbidden},
	// As issue_draft.write: the workspace's admins and members, not its
	// guests (M7 design 3.7, 3.10, P3b spec 2.2, R1).
	"workspace_view.read":   {allowed, allowed, forbidden, invisible, invisible, invisible, forbidden},
	"workspace_view.create": {allowed, allowed, forbidden, invisible, invisible, invisible, forbidden},
	"workspace_view.update": {allowed, allowed, forbidden, invisible, invisible, invisible, forbidden},
	"workspace_view.delete": {allowed, allowed, forbidden, invisible, invisible, invisible, forbidden},
	// As workspace_view.read: one's own favorites, the workspace's admins
	// and members, not its guests (M7 design 3.8, 3.10, P3c spec 2.2).
	"favorite.read":  {allowed, allowed, forbidden, invisible, invisible, invisible, forbidden},
	"favorite.write": {allowed, allowed, forbidden, invisible, invisible, invisible, forbidden},
	// As notification.read: one's own recent visits, every active member of
	// the workspace (M7 design 3.9, 3.10, P3d spec 2.2).
	"recent_visit.read":  {allowed, allowed, allowed, invisible, invisible, invisible, forbidden},
	"recent_visit.write": {allowed, allowed, allowed, invisible, invisible, invisible, forbidden},
	// As workspace.update: a workspace's webhooks, its admins alone (M8 design 3.10, M8 P2b spec §2.6).
	"webhook.read":  {allowed, forbidden, forbidden, invisible, invisible, invisible, forbidden},
	"webhook.write": {allowed, forbidden, forbidden, invisible, invisible, invisible, forbidden},
	// PA, PM, PG, WM demoted to PG, PM+WA, WA- private, WM- public, WM- private, WG- public, WG- private, P-before,
	// P-before public, X, workspace role outside the three public, above the three public, project role outside the
	// three, workspace role outside the three project admin (projectIdentities)
	"project.read": {allowed, allowed, allowed, allowed, allowed, allowed, allowed, invisible, invisible, invisible, invisible, allowed,
		invisible, invisible, invisible, forbidden, forbidden},
	"project.update": {allowed, forbidden, forbidden, forbidden, allowed, forbidden, forbidden, invisible, invisible, invisible, invisible,
		forbidden, invisible, invisible, invisible, forbidden, forbidden},
	"project.archive": {allowed, forbidden, forbidden, forbidden, allowed, forbidden, forbidden, invisible, invisible, invisible, invisible,
		forbidden, invisible, invisible, invisible, forbidden, forbidden},
	"project.unarchive": {allowed, forbidden, forbidden, forbidden, allowed, forbidden, forbidden, invisible, invisible, invisible,
		invisible, forbidden, invisible, invisible, invisible, forbidden, forbidden},
	"project.delete": {allowed, forbidden, forbidden, forbidden, allowed, forbidden, forbidden, invisible, invisible, invisible, invisible,
		forbidden, invisible, invisible, invisible, forbidden, forbidden},
	"project_preferences.read": {allowed, allowed, allowed, allowed, allowed, forbidden, forbidden, invisible, invisible, invisible,
		invisible, forbidden, invisible, invisible, invisible, forbidden, forbidden},
	"project_preferences.update": {allowed, allowed, allowed, allowed, allowed, forbidden, forbidden, invisible, invisible, invisible,
		invisible, forbidden, invisible, invisible, invisible, forbidden, forbidden},
	"project_member.list": {allowed, allowed, allowed, allowed, allowed, forbidden, forbidden, invisible, invisible, invisible, invisible,
		forbidden, invisible, invisible, invisible, forbidden, forbidden},
	"project_member.add": {allowed, forbidden, forbidden, forbidden, allowed, forbidden, forbidden, invisible, invisible, invisible, invisible,
		forbidden, invisible, invisible, invisible, forbidden, forbidden},
	// As project.read: the guest's 403 is the use case's (M3 design 3.5).
	"project.join": {allowed, allowed, allowed, allowed, allowed, allowed, allowed, invisible, invisible, invisible, invisible, allowed,
		invisible, invisible, invisible, forbidden, forbidden},
	// As project_member.add: the relative rules are the use case's (M3
	// design 3.5).
	"project_member.update": {allowed, forbidden, forbidden, forbidden, allowed, forbidden, forbidden, invisible, invisible, invisible,
		invisible, forbidden, invisible, invisible, invisible, forbidden, forbidden},
	// As project_member.update.
	"project_member.remove": {allowed, forbidden, forbidden, forbidden, allowed, forbidden, forbidden, invisible, invisible, invisible,
		invisible, forbidden, invisible, invisible, invisible, forbidden, forbidden},
	// As project_member.list: every active member of the project.
	"project.leave": {allowed, allowed, allowed, allowed, allowed, forbidden, forbidden, invisible, invisible, invisible, invisible,
		forbidden, invisible, invisible, invisible, forbidden, forbidden},
	// As project_member.list.
	"state.list": {allowed, allowed, allowed, allowed, allowed, forbidden, forbidden, invisible, invisible, invisible, invisible,
		forbidden, invisible, invisible, invisible, forbidden, forbidden},
	// As project.update: not the project's guests.
	"state.create": {allowed, forbidden, forbidden, forbidden, allowed, forbidden, forbidden, invisible, invisible, invisible, invisible,
		forbidden, invisible, invisible, invisible, forbidden, forbidden},
	"state.update": {allowed, forbidden, forbidden, forbidden, allowed, forbidden, forbidden, invisible, invisible, invisible, invisible,
		forbidden, invisible, invisible, invisible, forbidden, forbidden},
	"state.delete": {allowed, forbidden, forbidden, forbidden, allowed, forbidden, forbidden, invisible, invisible, invisible, invisible,
		forbidden, invisible, invisible, invisible, forbidden, forbidden},
	"state.mark_default": {allowed, forbidden, forbidden, forbidden, allowed, forbidden, forbidden, invisible, invisible, invisible,
		invisible, forbidden, invisible, invisible, invisible, forbidden, forbidden},
	// As state.list.
	"label.list": {allowed, allowed, allowed, allowed, allowed, forbidden, forbidden, invisible, invisible, invisible, invisible,
		forbidden, invisible, invisible, invisible, forbidden, forbidden},
	// As state.create.
	"label.create": {allowed, forbidden, forbidden, forbidden, allowed, forbidden, forbidden, invisible, invisible, invisible, invisible,
		forbidden, invisible, invisible, invisible, forbidden, forbidden},
	"label.update": {allowed, forbidden, forbidden, forbidden, allowed, forbidden, forbidden, invisible, invisible, invisible, invisible,
		forbidden, invisible, invisible, invisible, forbidden, forbidden},
	"label.delete": {allowed, forbidden, forbidden, forbidden, allowed, forbidden, forbidden, invisible, invisible, invisible, invisible,
		forbidden, invisible, invisible, invisible, forbidden, forbidden},
	// The project's admins and members, not its guests (M4 design 3.4).
	"issue.create": {allowed, allowed, forbidden, forbidden, allowed, forbidden, forbidden, invisible, invisible, invisible, invisible,
		forbidden, invisible, invisible, invisible, forbidden, forbidden},
	// As project_member.list: every active member of the project, the guest
	// rule the issue module's (M4 design 3.4).
	"issue_comment.write":  {allowed, allowed, allowed, allowed, allowed, forbidden, forbidden, invisible, invisible, invisible, invisible, forbidden, invisible, invisible, invisible, forbidden, forbidden},
	"issue_reaction.write": {allowed, allowed, allowed, allowed, allowed, forbidden, forbidden, invisible, invisible, invisible, invisible, forbidden, invisible, invisible, invisible, forbidden, forbidden},
	"issue_comment.create": {allowed, allowed, allowed, allowed, allowed, forbidden, forbidden, invisible, invisible, invisible, invisible,
		forbidden, invisible, invisible, invisible, forbidden, forbidden},
	// Reading uses the same project roles as creating a comment.
	"issue.read": {allowed, allowed, allowed, allowed, allowed, forbidden, forbidden, invisible, invisible, invisible, invisible,
		forbidden, invisible, invisible, invisible, forbidden, forbidden},
	// As issue.create (M4 design 3.4).
	"issue_description_version.read": {allowed, allowed, forbidden, forbidden, allowed, forbidden, forbidden, invisible, invisible, invisible, invisible,
		forbidden, invisible, invisible, invisible, forbidden, forbidden},
	"issue.update": {allowed, allowed, forbidden, forbidden, allowed, forbidden, forbidden, invisible, invisible, invisible, invisible,
		forbidden, invisible, invisible, invisible, forbidden, forbidden},
	// As project.update for a caller who did not create the work item;
	// creatorCells has its creators' (M4 design 3.4).
	"issue.delete": {allowed, forbidden, forbidden, forbidden, allowed, forbidden, forbidden, invisible, invisible, invisible, invisible,
		forbidden, invisible, invisible, invisible, forbidden, forbidden},
	// As issue.create (M4 design 3.4).
	"issue.archive": {allowed, allowed, forbidden, forbidden, allowed, forbidden, forbidden, invisible, invisible, invisible, invisible,
		forbidden, invisible, invisible, invisible, forbidden, forbidden},
	// As issue.read: every active member of the project submits to its
	// intake, its guest too (M7 design 3.10).
	"intake.submit": {allowed, allowed, allowed, allowed, allowed, forbidden, forbidden, invisible, invisible, invisible, invisible,
		forbidden, invisible, invisible, invisible, forbidden, forbidden},
	// As state.create: the project's admins, and the workspace's admin who
	// is its active member (M7 design 3.10, 15 B).
	"intake.triage": {allowed, forbidden, forbidden, forbidden, allowed, forbidden, forbidden, invisible, invisible, invisible, invisible,
		forbidden, invisible, invisible, invisible, forbidden, forbidden},
	// As issue.read: every active member of the project reads its intake,
	// and changes a work item of it, its guest too; whose submission he
	// sees and changes, and what a guest changes, are the issue module's
	// (M7 design 3.10, P2b spec 2.3, 2.4).
	"intake.read": {allowed, allowed, allowed, allowed, allowed, forbidden, forbidden, invisible, invisible, invisible, invisible,
		forbidden, invisible, invisible, invisible, forbidden, forbidden},
	"intake.update": {allowed, allowed, allowed, allowed, allowed, forbidden, forbidden, invisible, invisible, invisible, invisible,
		forbidden, invisible, invisible, invisible, forbidden, forbidden},
	// As issue.delete for a caller who did not submit the work item;
	// creatorCells has its submitters' (M7 design 3.10, P2b spec 2.5).
	"intake.delete": {allowed, forbidden, forbidden, forbidden, allowed, forbidden, forbidden, invisible, invisible, invisible, invisible,
		forbidden, invisible, invisible, invisible, forbidden, forbidden},
	// As issue.read: every active member of the project, the guest's
	// OwnOnly filtering the planning module's (M6 design 3.7).
	"cycle.read": {allowed, allowed, allowed, allowed, allowed, forbidden, forbidden, invisible, invisible, invisible, invisible,
		forbidden, invisible, invisible, invisible, forbidden, forbidden},
	// As issue.create: the project's admins and members, not its guests;
	// an OwnOnly grant's refusal is the planning module's (M6 design 3.7).
	"cycle.write": {allowed, allowed, forbidden, forbidden, allowed, forbidden, forbidden, invisible, invisible, invisible, invisible,
		forbidden, invisible, invisible, invisible, forbidden, forbidden},
	// As issue.delete: the project's admins; creatorCells has its creators'
	// (M6 design 3.7).
	"cycle.delete": {allowed, forbidden, forbidden, forbidden, allowed, forbidden, forbidden, invisible, invisible, invisible, invisible,
		forbidden, invisible, invisible, invisible, forbidden, forbidden},
	// As cycle.read: every active member of the project reads and changes
	// his own display settings on a cycle's page, the guest and an OwnOnly
	// grant too (M6 P3b spec 2.3, R6).
	"cycle.preferences": {allowed, allowed, allowed, allowed, allowed, forbidden, forbidden, invisible, invisible, invisible, invisible,
		forbidden, invisible, invisible, invisible, forbidden, forbidden},
	// As cycle.read: every active member of the project reads modules, the
	// guest's OwnOnly filtering the planning module's (M6 design 3.7).
	"module.read": {allowed, allowed, allowed, allowed, allowed, forbidden, forbidden, invisible, invisible, invisible, invisible,
		forbidden, invisible, invisible, invisible, forbidden, forbidden},
	// As cycle.write: the project's admins and members, not its guests; an
	// OwnOnly grant's refusal is the planning module's (M6 design 3.7).
	"module.write": {allowed, allowed, forbidden, forbidden, allowed, forbidden, forbidden, invisible, invisible, invisible, invisible,
		forbidden, invisible, invisible, invisible, forbidden, forbidden},
	// As cycle.delete: the project's admins; creatorCells has its creators'
	// (M6 design 3.7).
	"module.delete": {allowed, forbidden, forbidden, forbidden, allowed, forbidden, forbidden, invisible, invisible, invisible, invisible,
		forbidden, invisible, invisible, invisible, forbidden, forbidden},
	// As cycle.preferences, on a module's page.
	"module.preferences": {allowed, allowed, allowed, allowed, allowed, forbidden, forbidden, invisible, invisible, invisible, invisible,
		forbidden, invisible, invisible, invisible, forbidden, forbidden},
	// As cycle.read: every active member of the project reads its views,
	// the guest's OwnOnly filtering the navigation module's (M7 P3b spec
	// 2.2).
	"view.read": {allowed, allowed, allowed, allowed, allowed, forbidden, forbidden, invisible, invisible, invisible, invisible,
		forbidden, invisible, invisible, invisible, forbidden, forbidden},
	// As cycle.write: the project's admins and members, not its guests;
	// the owner's and the admin's relative rules and the toggle are the
	// navigation module's (M7 P3b spec 2.2).
	"view.create": {allowed, allowed, forbidden, forbidden, allowed, forbidden, forbidden, invisible, invisible, invisible, invisible,
		forbidden, invisible, invisible, invisible, forbidden, forbidden},
	"view.update": {allowed, allowed, forbidden, forbidden, allowed, forbidden, forbidden, invisible, invisible, invisible, invisible,
		forbidden, invisible, invisible, invisible, forbidden, forbidden},
	"view.delete": {allowed, allowed, forbidden, forbidden, allowed, forbidden, forbidden, invisible, invisible, invisible, invisible,
		forbidden, invisible, invisible, invisible, forbidden, forbidden},
}

// creatorCells is every row with AllowCreator decided for every identity of
// projectIdentities who created the target work item (M4 design 3.4): the
// project's member who created it is allowed too, and no one else whom
// tableCells refuses: not the project's guest who created it (WM demoted to
// PG among them), not a creator who is not an active member of the project,
// and not a project role outside the three.
var creatorCells = map[shared.Action][]outcome{
	"issue.delete": {allowed, allowed, forbidden, forbidden, allowed, forbidden, forbidden, invisible, invisible, invisible, invisible,
		forbidden, invisible, invisible, invisible, forbidden, forbidden},
	"cycle.delete": {allowed, allowed, forbidden, forbidden, allowed, forbidden, forbidden, invisible, invisible, invisible, invisible,
		forbidden, invisible, invisible, invisible, forbidden, forbidden},
	"module.delete": {allowed, allowed, forbidden, forbidden, allowed, forbidden, forbidden, invisible, invisible, invisible, invisible,
		forbidden, invisible, invisible, invisible, forbidden, forbidden},
	"intake.delete": {allowed, allowed, forbidden, forbidden, allowed, forbidden, forbidden, invisible, invisible, invisible, invisible,
		forbidden, invisible, invisible, invisible, forbidden, forbidden},
}

// cells decides rule for each identity of its level, who created the target
// work item when creator is true.
func cells(t *testing.T, rule domain.Rule, creator bool) []outcome {
	t.Helper()
	var out []outcome
	if rule.Level == domain.LevelWorkspace {
		for _, id := range workspaceIdentities {
			_, err := domain.Decide(rule, domain.Facts{Workspace: id.ws, Creator: creator})
			out = append(out, outcomeOf(t, err))
		}
		return out
	}
	for _, id := range projectIdentities {
		_, err := domain.Decide(rule, domain.Facts{Workspace: id.ws, Project: &domain.Project{Public: id.public, Member: id.member},
			Creator: creator})
		out = append(out, outcomeOf(t, err))
	}
	return out
}

// Each row decides its cells for a caller who did not create the target
// work item, and for one who did: a row with AllowCreator its creatorCells,
// any other the same cells, the creator counting for nothing.
func TestEveryRuleDecidesItsCells(t *testing.T) {
	if got, want := domain.RuleKeys(), slices.Sorted(maps.Keys(tableCells)); !slices.Equal(got, want) {
		t.Fatalf("the rule table has rows %q; the cells here are for %q", got, want)
	}
	for _, action := range domain.RuleKeys() {
		rule, ok := domain.RuleFor(action)
		if !ok {
			t.Fatalf("RuleFor(%q) found no row, though RuleKeys lists it", action)
		}
		if got := cells(t, rule, false); !slices.Equal(got, tableCells[action]) {
			t.Errorf("%s decides %q, want %q", action, got, tableCells[action])
		}
		want, byCreator := creatorCells[action]
		if !byCreator {
			want = tableCells[action]
		}
		if byCreator != rule.AllowCreator {
			t.Errorf("%s: AllowCreator %t, and creatorCells has a row for it %t", action, rule.AllowCreator, byCreator)
		}
		if got := cells(t, rule, true); !slices.Equal(got, want) {
			t.Errorf("%s decides %q for the work item's creator, want %q", action, got, want)
		}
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
