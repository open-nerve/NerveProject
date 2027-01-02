package app

import (
	"strings"
	"testing"

	"github.com/open-nerve/NerveProject/server/internal/modules/mcp/domain"
)

func TestMixedToolGuidanceDistinguishesHandoffs(t *testing.T) {
	q := adminCardQuery(t)
	cards := adminCards(t, q)
	for tool, words := range map[string][]string{
		"manage_workspace":     {"401", "勿重试", "本人核对"},
		"manage_invitations":   {"只读", "list", "declined", "本人提交", "不发送邮件"},
		"manage_webhook":       {"本人提交", "rotate", "test", "不代表送达"},
		"manage_drafts":        {"只读", "publish", "批准", "delete"},
		"get_files":            {"只读", "metadata", "open", "本人", "approval_url"},
		"attach_file":          {"waiting_comment", "attachment_ref", "approval_url"},
		"update_notifications": {"refs", "多条", "批准", "explicit_all=true", "仅整栏", "本人提交"},
		"plan_overview":        {"kind=module", "include=links", "plan"},
	} {
		d := cards[tool]["description"].(string)
		for _, word := range words {
			if !strings.Contains(d, word) {
				t.Errorf("%s lacks %s in %s", tool, word, d)
			}
		}
	}
	live := domain.Released()
	keys := live.Choices()
	for _, key := range []string{"N.mark_all", "F.open", "R.module:plan", "F.upload:preview", "F.upload:request_key", "A.leave", "A.delete", "R.files"} {
		delete(keys, key)
	}
	q.Catalog = live.Project(keys, false)
	limited := adminCards(t, q)
	for tool, words := range map[string][]string{
		"manage_workspace":     {"401"},
		"plan_overview":        {"include=links"},
		"update_notifications": {"整栏", "本人提交", "explicit_all"},
		"attach_file":          {"preview", "request_key", "attachment_ref", "waiting_comment"},
	} {
		d := limited[tool]["description"].(string)
		for _, word := range words {
			if strings.Contains(d, word) {
				t.Errorf("%s mentions unavailable %s in %s", tool, word, d)
			}
		}
	}
}

func TestManagementHintsMatchTheInputTypeAndProducer(t *testing.T) {
	cards := adminCards(t, adminCardQuery(t))
	for path, word := range map[string]string{
		"manage_project.changes.features.cycle":          "cycles",
		"manage_project.changes.features.module":         "modules",
		"manage_project.changes.features.guest_view_all": "访客",
		"manage_invitations.invitation_ref":              "invitation_ref",
		"manage_module.changes.due":                      "YYYY-MM-DD",
		"manage_module.changes.lead":                     "assign",
		"manage_cycle.changes.end":                       "成对",
		"attach_file.parent":                             "工作项",
	} {
		keys := strings.Split(path, ".")
		node := cards[keys[0]]["inputSchema"].(object)
		for _, key := range keys[1:] {
			node = node["properties"].(object)[key].(object)
		}
		if !strings.Contains(node["description"].(string), word) {
			t.Errorf("wrong hint for %s: %s", path, node["description"])
		}
	}
}

func TestDraftOnlyFileDestinations(t *testing.T) {
	q := adminCardQuery(t)
	keys := domain.Released().Choices()
	delete(keys, "R.issue")
	q.Projects[0].Keys = keys
	q.Catalog = domain.Released().Project(keys, false)
	cards := adminCards(t, q)
	for tool, key := range map[string]string{"attach_file": "parent", "manage_file": "destination"} {
		schema := cards[tool]["inputSchema"].(object)
		var seen bool
		for _, row := range schema["examples"].([]object) {
			if row[key] == nil {
				continue
			}
			seen = true
			if row[key] != "ref_本人草稿" || tool == "attach_file" && row["purpose"] != "draft" {
				t.Errorf("unsupported %s example %v", tool, row)
			}
		}
		if !seen {
			t.Error("missing example", tool)
		}
	}
}
