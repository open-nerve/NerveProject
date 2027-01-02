package app

import (
	"strings"
	"testing"

	"github.com/open-nerve/NerveProject/server/internal/modules/mcp/domain"
)

func TestPersonalCardsEveryBranch(t *testing.T) {
	t.Parallel()
	live := domain.PersonalCatalog()
	for _, tool := range live.Project(live.Choices(), false) {
		for _, b := range tool.Branches {
			args := example(b)
			if args == nil || !b.ValidInput(args) || b.Right == "R.files" && args["parent"] == nil && args["file"] == nil {
				t.Error("missing runnable example", tool.Name, b.Right)
			}
		}
	}
}
func TestPersonalCardsWithoutWriteChoices(t *testing.T) {
	t.Parallel()
	live := domain.PersonalCatalog()
	keys := live.Choices()
	for _, tool := range live {
		for _, b := range tool.Branches {
			if b.Confirmation != domain.Read {
				delete(keys, b.Right)
			}
		}
	}
	q := Query{Catalog: live.Project(keys, false)}
	for _, tool := range q.Catalog {
		if tool.Phase != 5 {
			continue
		}
		text := q.Description(tool) + cardTitle(tool)
		for _, word := range []string{"发布", "上传", "打开", "记录访问", "修改", "保存草稿", "继续", "批准", "调整", "request_key"} {
			if strings.Contains(text, word) {
				t.Error(tool.Name, word)
			}
		}
	}
}

func TestPersonalHintsFollowProjectedInputs(t *testing.T) {
	t.Parallel()
	live := domain.PersonalCatalog()
	keys := live.Choices()
	for _, k := range []string{"N.set_preferences:changes.navigation_project_limit", "N.set_preferences:changes.navigation_control_preference", "W.title", "R.files:file", "F.open", "N.read_one", "N.unread", "N.archive", "N.unarchive", "N.snooze", "N.unsnooze"} {
		delete(keys, k)
	}
	q := Query{Catalog: live.Project(keys, false)}
	for _, tool := range q.Catalog {
		text := q.Description(tool)
		for _, b := range tool.Branches {
			arg := example(b)
			switch b.Right {
			case "N.mark_all":
				if arg["action"] != "read" || arg["explicit_all"] != true || strings.Contains(text, "支持 all") || !strings.Contains(text, "action=read") {
					t.Fatal("mark action differs", text)
				}
			case "N.set_preferences", "N.preferences":
				if arg == nil || arg["target"] == "workspace" || strings.Contains(text, "workspace") || !b.ValidInput(arg) {
					t.Fatal("unusable preference example", arg)
				}
				if b.Right == "N.set_preferences" {
					changes, _ := arg["changes"].(object)
					if changes["display_filters"] == nil && changes["display_properties"] == nil {
						t.Fatal("missing layout example")
					}
				}
			case "R.files":
				if strings.Contains(text, "二选一") || strings.Contains(text, "打开") {
					t.Fatal("unauthorized file hint", text)
				}
			case "B.create", "B.update", "W.edit_intake":
				if arg == nil || !b.ValidInput(arg) {
					t.Fatal("missing projected branch example", b.Right)
				}
			}
		}
	}
	for _, tool := range []string{"get_notifications", "update_notifications"} {
		if s := fieldHint(tool, "archived", domain.Argument{Kind: "boolean"}); strings.Contains(s, "项目") || !strings.Contains(s, "归档") {
			t.Fatal("wrong archive field", s)
		}
	}
	if s := fieldHint("submit_intake", "due", domain.Argument{Kind: "string"}); strings.Contains(s, "区间") || !strings.Contains(s, "YYYY-MM-DD") {
		t.Fatal("intake dates", s)
	}
}
