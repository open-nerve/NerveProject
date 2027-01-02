package bootstrap

import (
	"encoding/json"
	"fmt"
	"maps"
	"slices"
	"strings"
	"testing"

	"github.com/getkin/kin-openapi/openapi3"

	"github.com/open-nerve/NerveProject/server/internal/modules/access"
	"github.com/open-nerve/NerveProject/server/internal/modules/mcp"
	"github.com/open-nerve/NerveProject/server/internal/platform/apidoc"
)

// Excluded operations remain available only through their original entry.
var nativeOnly = []string{
	"register",
	"login",
	"refreshTokens",
	"logout",
	"updateMe",
	"updateProfile",
	"deactivateMe",
	"changePassword",
	"listApiTokens",
	"createApiToken",
	"revokeApiToken",
	"getWorkspaceInvitation",
	"acceptWorkspaceInvitation",
	"declineWorkspaceInvitation",
	"getOpenApiDocument",
	"listApiCalls",
}

func TestMCPBaselineCoverage(t *testing.T) {
	t.Parallel()
	defs := mcp.Contracts{}.Inventory()
	if err := checkMCPCoverage(defs); err != nil {
		t.Fatal(err)
	}
	for _, bad := range []string{"getMe", "undeclared.role", "deleteIssue", "lost branch"} {
		c := mcp.Contracts{}.Inventory()
		switch bad {
		case "getMe":
			c[1].Operations = append(c[1].Operations, bad)
		case "undeclared.role":
			c[3].Branches[0].Native = append(c[3].Branches[0].Native, bad)
		case "lost branch":
			c[2].Branches = c[2].Branches[:1]
		default:
			for i, d := range c {
				c[i].Operations = slices.DeleteFunc(d.Operations, func(s string) bool { return s == bad })
			}
		}
		if err := checkMCPCoverage(c); err == nil || !strings.Contains(err.Error(), bad) {
			t.Errorf("mutation %s: %v", bad, err)
		}
	}
}

func checkMCPCoverage(c mcp.Catalog) error {
	if err := c.Validate(); err != nil {
		return err
	}
	var spec openapi3.T
	if err := json.Unmarshal(apidoc.OpenAPI(), &spec); err != nil {
		return err
	}
	ops := map[string]bool{}
	for _, p := range spec.Paths.Map() {
		for _, op := range p.Operations() {
			if op.OperationID != "" {
				ops[op.OperationID] = true
			}
		}
	}
	// Browser-only additions must exist, and may never count as native tool coverage.
	for _, id := range []string{"presentConsent", "verifyConsent", "decideConsent", "listConnections", "getConnection", "disconnectConnection",
		"listApprovals", "presentApproval", "verifyApproval", "decideApproval", "handoffApproval", "prepareDestination", "listConnectionHistory"} {
		if !ops[id] {
			return fmt.Errorf("missing management operation %s", id)
		}
		delete(ops, id)
	}
	actions := map[string]bool{}
	for _, key := range access.RuleKeys() {
		actions[string(key)] = false
	}
	if len(ops) != 169 || len(nativeOnly) != 16 || len(actions) != 83 {
		return fmt.Errorf("baseline changed: %d/%d/%d", len(ops), len(nativeOnly), len(actions))
	}
	for _, key := range nativeOnly {
		if !ops[key] {
			return fmt.Errorf("unknown excluded operation: %s", key)
		}
		delete(ops, key)
	}
	for _, tool := range c {
		if n := branchCounts[tool.Name]; n != len(tool.Branches) {
			return fmt.Errorf("lost branch: %s has %d, expected %d", tool.Name, len(tool.Branches), n)
		}
		for _, name := range tool.Operations {
			if !ops[name] {
				return fmt.Errorf("%s owns duplicate or unknown operation %s", tool.Name, name)
			}
			delete(ops, name)
		}
		for _, b := range tool.Branches {
			for _, name := range b.Native {
				if _, ok := actions[name]; !ok {
					return fmt.Errorf("%s references unknown action %s", tool.Name, name)
				}
				actions[name] = true
			}
		}
	}
	if len(ops) > 0 {
		return fmt.Errorf("unowned: %v", slices.Sorted(maps.Keys(ops)))
	}
	for name, used := range actions {
		if !used {
			return fmt.Errorf("action %s unused", name)
		}
	}
	return nil
}

var branchCounts = map[string]int{
	"get_context":             3,
	"find_people":             5,
	"get_project":             4,
	"get_brief":               4,
	"get_operation":           2,
	"continue_operation":      1,
	"find_issues":             3,
	"get_issue":               2,
	"create_issue":            1,
	"update_issue":            1,
	"batch_update_issues":     1,
	"split_issue":             2,
	"relate_issues":           2,
	"archive_or_delete_issue": 3,
	"discuss_issue":           3,
	"watch_or_react":          4,
	"manage_web_links":        6,
	"list_intake":             2,
	"submit_intake":           1,
	"edit_intake":             2,
	"triage_intake":           5,
	"manage_drafts":           6,
	"plan_overview":           2,
	"manage_cycle":            5,
	"manage_module":           5,
	"transfer_cycle":          1,
	"get_notifications":       1,
	"update_notifications":    7,
	"use_view":                2,
	"save_view":               3,
	"organize_shortcuts":      8,
	"display_preferences":     2,
	"get_files":               2,
	"attach_file":             1,
	"manage_file":             2,
	"start_project":           1,
	"manage_project":          6,
	"manage_workflow":         4,
	"manage_workspace":        4,
	"manage_members":          3,
	"manage_invitations":      4,
	"inspect_webhook":         3,
	"manage_webhook":          5,
}
