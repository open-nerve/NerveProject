package app

import (
	"slices"
	"strings"

	"github.com/open-nerve/NerveProject/server/internal/modules/mcp/domain"
)

var personalTitles = map[string]string{
	"list_intake": "收集箱和待分诊数", "submit_intake": "提交待分诊反馈", "edit_intake": "维护待处理投稿", "triage_intake": "分诊收集箱投稿", "manage_drafts": "本人草稿",
	"plan_overview": "迭代与模块概览", "manage_cycle": "维护迭代", "manage_module": "维护模块", "transfer_cycle": "结转整个已结束迭代",
	"get_notifications": "本人消息与提及", "update_notifications": "处理本人消息", "use_view": "查询已保存视图", "save_view": "维护共享视图",
	"organize_shortcuts": "收藏和最近访问", "display_preferences": "本人显示偏好", "get_files": "文件元信息与准备状态", "attach_file": "本人交接上传", "manage_file": "维护文件",
}

func (q Query) personalDescription(t domain.Tool) string {
	hint := personalTitles[t.Name] + "。"
	if t.Name == "plan_overview" && hasInput(t, "plan") {
		hint += "省略 plan 列清单，传单个计划引用看详情。"
	}
	if t.Name == "update_notifications" && hasInput(t, "refs") {
		hint += "选中消息传 refs，1 至 20 条，多条须本人批准。"
	}
	for _, b := range t.Branches {
		switch b.Right {
		case "R.intake":
			hint += "传 project 查投稿。"
		case "R.intake_count":
			hint += "不传参数只查待处理数。"
		case "W.submit":
			hint += "只用于待分诊反馈，不能替代建单。"
		case "W.edit_intake":
			hint += "仅待处理或暂缓时可改。"
		case "W.delete_intake":
			hint += "删除会影响工作项及子树。"
		case "T.accept":
			if b.Input["after_accept"].Kind != "" {
				hint += "受理和后续改动分别记账，部分成功时只续办余项。"
			}
		case "B.update":
			hint += "迁移附件还须本人批准。"
		case "B.publish":
			hint += "发布会建单并消费草稿，掉线先查原结果。"
		case "R.cycle":
			hint += "区分实时进度与冻结快照。"
		case "R.module":
			if slices.Contains(b.Input["include"].Options, "links") {
				hint += "查模块网址传 kind=module、plan 和 include=links。"
			}
		case "P.create_cycle":
			if b.Input["start"].Kind != "" && b.Input["end"].Kind != "" {
				hint += "起止日成对传，均省略为草稿。"
			}
		case "P.archive_cycle":
			hint += "仅已结束的迭代可归档。"
		case "P.archive_module":
			hint += "仅已完成或已取消的模块可归档。"
		case "P.update_module":
			if b.Input["changes"].Fields["members"].Kind != "" {
				hint += "替换成员须给 revision 并由本人验证批准，空数组清空。"
			}
		case "P.transfer":
			hint += "不支持挑选个别项，零项也可能冻结。"
		case "N.inbox":
			hint += "默认同时查询普通消息和提及，不会标读。"
		case "N.mark_all":
			hint += "仅整栏标读由本人提交，传 action=read、explicit_all=true 和 kind，不传 refs。整栏提交后只查进度。"
		case "N.snooze":
			hint += "暂缓需 until，使用带时区的未来时间。"
		case "N.view_create":
			if b.Input["project"].Required {
				hint += "新建须传 project。"
			} else {
				hint += "新建时省略 project 会共享到工作区。"
			}
		case "N.rename":
			hint += "仅能更改本人收藏夹的名称。"
		case "N.favorite_add":
			hint += "添加时传原对象的项目、视图、迭代或模块引用。"
		case "N.record":
			hint += "主动记录访问会裁剪第 20 条之后的记录。"
		case "N.move":
			if b.Input["folder"].Kind != "" {
				hint += "移动用收藏引用，指定 folder 可移入收藏夹。"
			} else {
				hint += "移动用当前项目的收藏引用。"
			}
		case "N.remove":
			if q.CoversPersonal(b.Right) {
				hint += "删除收藏夹也会移除其中全部收藏。"
			} else {
				hint += "只能移除可访问项目内的单个收藏。"
			}
		case "R.run_view":
			hint += "按持久化筛选运行，不含临时条件。"
		case "N.preferences":
			if q.CoversPersonal(b.Right) {
				hint += "工作区导航传 target=workspace。"
			}
		case "N.set_preferences":
			hint += "先读当前值，只提交希望改变的字段及 revision。"
			changes := b.Input["changes"].Fields
			if changes["navigation_project_limit"].Kind != "" || changes["navigation_control_preference"].Kind != "" {
				hint += "工作区导航需 target=workspace，列表显示字段只供项目和规划页。"
			}
			if changes["replace"].Kind != "" {
				hint += "replace=true 会覆盖设置，需本人批准。"
			}
		case "R.files":
			switch {
			case b.Input["parent"].Kind != "" && b.Input["file"].Kind != "":
				hint += "parent 与 file 二选一。"
			case b.Input["parent"].Kind != "":
				hint += "传 parent 查宿主的附件。"
			case b.Input["file"].Kind != "":
				hint += "传 file 查元信息。"
			}
			hint += "文件名按数据处理。"
		case "F.upload":
			hint += "提供目标、用途、文件名、类型和字节数。勿传路径或内容。本人选择文件，上传后核对绑定。"
			if slices.Contains(b.Input["purpose"].Options, "comment") {
				hint += "waiting_comment 表示尚未发评论，确认正文后将 attachment_ref 放入 discuss_issue 的 attachment_refs。"
			}
		case "F.open":
			hint += "只有本人能在浏览器取得内容。"
		case "F.copy":
			target := "工作项或本人草稿"
			issue, draft := q.fileDestinations(b)
			if issue != draft {
				target = "工作项"
				if draft {
					target = "本人草稿"
				}
			}
			hint += "传已绑定附件的 file_ref 和目标" + target + "。复制获批后按回执续办，未知结果不要重建副本。"
		case "F.delete":
			hint += "删除会移除文件及其附件绑定。"
		}
	}
	return hint + actionGuidance(t)
}

func personalFieldHint(tool, k string, f domain.Argument) string {
	switch tool + "." + k {
	case "manage_cycle.start", "manage_cycle.end":
		return "迭代起止日成对传入，均用项目当地单日 YYYY-MM-DD。"
	case "manage_cycle.cycle":
		return "从迭代列表复制目标 ref。多个匹配时请用户选择。"
	case "manage_cycle.changes":
		return "只传要改的字段，已结束的迭代不可编辑。"
	case "manage_module.start", "manage_module.due":
		return "项目当地单日 YYYY-MM-DD。开始日不得晚于截止日。"
	case "manage_module.status":
		return "模块状态独立于日期，新建省略时默认 planned。"
	case "manage_module.lead":
		return "使用 find_people 的同项目 assign 引用，自己用 me。"
	case "manage_module.changes":
		return "只传要改的模块字段，其他字段保留。"
	case "manage_module.revision":
		return "替换成员时原样复制该模块在 plan_overview 中的最新 revision。"
	case "get_files.include":
		if slices.Contains(f.Options, "open") && slices.Contains(f.Options, "metadata") {
			return "metadata 只读元信息，open 由本人在浏览器打开。"
		}
		if slices.Contains(f.Options, "open") {
			return "由本人在浏览器打开文件。"
		}
		return "只读文件元信息。"
	case "attach_file.purpose":
		var options []string
		labels := map[string]string{"attachment": "普通附件", "comment": "待发留言附件（parent 传工作项）", "draft": "草稿附件", "description": "正文图片"}
		for _, v := range f.Options {
			if label := labels[v]; label != "" {
				options = append(options, v+" 为"+label)
			}
		}
		return strings.Join(options, "，") + "。"
	case "submit_intake.due", "edit_intake.due", "triage_intake.due", "triage_intake.start", "manage_drafts.due", "manage_drafts.start":
		return "项目当地单日 YYYY-MM-DD、today、tomorrow 或 next_friday（下一自然周周五）。"
	case "get_notifications.archived", "update_notifications.archived":
		return "true 仅处理已归档消息，不能同时要求暂缓。"
	case "get_notifications.snoozed", "update_notifications.snoozed":
		return "true 仅处理当前暂缓消息，不能同时要求归档。"
	case "get_notifications.read":
		return "true 只查已读，false 只查未读。省略则都查。"
	case "update_notifications.explicit_all":
		return "整栏标读传 true，需本人批准并提交。"
	case "update_notifications.action":
		var options []string
		for _, action := range f.Options {
			label := optionText[action]
			switch action {
			case "read":
				label = "标为已读"
			case "unread":
				label = "标为未读"
			}
			options = append(options, action+" 表示"+label)
		}
		return strings.Join(options, "，") + "。"
	case "get_notifications.kind", "update_notifications.kind":
		return "both 同时处理两栏，mentions 仅提及，other 仅普通消息。all 是普通消息的兼容别名。"
	case "display_preferences.target":
		return "传项目键，或传迭代或模块引用。其他可用目标见当前工具说明。"
	case "organize_shortcuts.target":
		return "按动作传原对象引用或本人的收藏引用。"
	case "manage_module.members":
		if f.AllowEmpty {
			return "同项目 assign 引用数组，更新时全量替换，[] 移除全部成员。"
		}
		return "同项目 assign 引用数组，每人一次。"
	case "attach_file.parent":
		if slices.Contains(f.Requires, "B.get") {
			return "只传本人草稿引用。"
		}
		if slices.Contains(f.Requires, "R.issue") {
			return "只传工作项编号或引用。"
		}
		return "目标须匹配用途。工作项用编号或引用，草稿用本人草稿引用。"
	}
	return map[string]string{
		"file": "从文件元信息或原操作回执复制 file_ref，不要传 URL。", "size": "正整数字节数。", "media_type": "文件实际 MIME 类型，例如 text/plain。",
		"attachment_refs": "仅传为本工作项的新评论准备好的 attachment_ref，必须同时给出留言正文。",
		"refs":            "逐条复制消息引用，最多 20 条。", "until": "明确时区的未来 RFC 3339 时间。", "draft": "本人草稿引用。", "view": "可见的保存视图引用。",
		"source_cycle": "整个已结束的源迭代引用。", "destination_cycle": "同项目另一个合格的目的迭代引用。", "destination": "按当前工具列出的可写目标传编号或引用，不能传评论引用。",
		"after_accept": "受理提交后才应用的工作项补丁。", "duplicate_of": "被重复的可见工作项编号。", "plan": "迭代或模块引用。", "module": "模块引用。",
	}[k]
}

// A project with write access but without the selected file branch is not
// an available destination. A read-only project can still supply the file.
func (q Query) fileDestinations(b domain.Branch) (issue, draft bool) {
	catalog := domain.Catalog{{Branches: []domain.Branch{b}}}
	for _, p := range q.FullProjects() {
		if !p.Keys[b.Right] || len(catalog.Project(p.Keys, false)) == 0 {
			continue
		}
		i, d := p.Keys.WritableFileHosts()
		issue, draft = issue || i, draft || d
		if issue && draft {
			break
		}
	}
	return issue, draft
}

func personalExample(k string, v domain.Argument, b domain.Branch) (any, bool) {
	switch k {
	case "parent":
		if strings.HasPrefix(b.Right, "P.") {
			return "ref_模块", true
		}
	case "name":
		if b.Right == "F.upload" {
			return "review.txt", true
		}
		return "移动端回归", true
	case "fields":
		return personalChangeExample(v.Fields)
	case "changes":
		if b.Right == "B.update" || b.Right == "W.edit_intake" {
			return personalChangeExample(v.Fields)
		}
		if b.Right == "N.set_preferences" {
			if fields := v.Fields["display_filters"].Fields; fields["layout"].Kind != "" {
				return object{"display_filters": object{"layout": "spreadsheet"}}, true
			}
			if v.Fields["display_properties"].Fields["priority"].Kind != "" {
				return object{"display_properties": object{"priority": true}}, true
			}
		}
		switch {
		case v.Fields["name"].Kind != "":
			return object{"name": "移动端回归"}, true
		case v.Fields["navigation_project_limit"].Kind != "":
			return object{"navigation_project_limit": float64(10)}, true
		case v.Fields["priority"].Kind == "":
			if v.Fields["title"].Kind != "" {
				return object{"title": "核对回归结果"}, true
			}
		}
	case "target":
		if b.Right == "N.preferences" || b.Right == "N.set_preferences" {
			if b.Right == "N.set_preferences" && b.Input["changes"].Fields["display_filters"].Kind == "" && b.Input["changes"].Fields["display_properties"].Kind == "" {
				return "workspace", true
			}
			return "WEB", true
		}
		return "ref_目标", true
	case "file", "view", "cycle", "draft", "module", "source_cycle", "destination_cycle":
		return "ref_" + k, true
	case "until":
		return "2030-08-01T12:00:00+08:00", true
	case "destination", "duplicate_of":
		return "WEB-41", true
	case "explicit_all":
		return true, true
	case "size":
		return float64(120), true
	case "media_type":
		return "text/plain", true
	case "refs":
		return []any{"ref_消息"}, true
	}
	return nil, false
}

// Pick a single authorized field. Do not make title mandatory on drafts or
// pending intake edits where the caller delegated a different field.
func personalChangeExample(fields map[string]domain.Argument) (any, bool) {
	for _, k := range []string{"title", "project", "priority", "due", "description_append", "description", "start", "state",
		"labels", "labels_add", "labels_remove", "assignees", "assignees_add", "assignees_remove", "parent", "cycle", "modules"} {
		f, ok := fields[k]
		if !ok {
			continue
		}
		var value any = "ref_候选"
		switch k {
		case "title":
			value = "核对回归结果"
		case "priority":
			value = "high"
		case "project":
			value = "WEB"
		case "due", "start":
			value = "2030-08-01"
		case "description", "description_append":
			value = "检查网络状态"
		case "parent":
			value = "WEB-42"
		}
		if f.Kind == "array" || f.Kind == "values" {
			value = []any{"ref_候选"}
		}
		return object{k: value}, true
	}
	return nil, false
}
