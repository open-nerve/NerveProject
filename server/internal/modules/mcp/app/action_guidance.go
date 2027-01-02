package app

import (
	"strings"

	"github.com/open-nerve/NerveProject/server/internal/modules/mcp/domain"
)

// Describe the selector actually accepted by this card, not the branch's
// internal name. Handoffs are scoped to their actions, never the entire tool.
func actionGuidance(t domain.Tool) string {
	var selector string
	switch t.Name {
	case "get_files":
		selector = "include"
	case "plan_overview":
		selector = "kind"
	case "triage_intake":
		selector = "decision"
	default:
		if hasInput(t, "action") {
			selector = "action"
		}
	}
	write, ordinary, approval, handoff := false, false, false, false
	for _, b := range t.Branches {
		write = write || b.Confirmation != domain.Read
		ordinary = ordinary || b.Confirmation == domain.Write
		approval = approval || b.Confirmation >= domain.Approve
		handoff = handoff || b.Confirmation >= domain.Handoff
	}
	var s string
	if t.Name == "manage_web_links" {
		for _, kind := range []struct{ prefix, label string }{{"W.", "工作项编号"}, {"P.", "模块引用"}} {
			if actions := selectorGuidance(t, selector, kind.prefix); actions != "" {
				s += "parent 传" + kind.label + "时 " + actions
			}
		}
	} else if selector != "" {
		s = selectorGuidance(t, selector, "")
	}
	if !write {
		return s
	}
	if selector == "" && approval && !handoff {
		s += "执行须本人批准。"
	}
	if hasInput(t, "preview") {
		s += "仅预览用 preview=true。"
	}
	if hasInput(t, "request_key") {
		s += "同一写入复用 request_key。"
		if ordinary {
			s += "普通写入省略键只准备计划。"
		}
	}
	if approval || hasRight(t, "W.update") || hasRight(t, "W.relate") || t.Name == "update_notifications" || t.Name == "manage_module" || t.Name == "display_preferences" || t.Name == "manage_drafts" {
		s += "需批准时请本人打开 approval_url。"
	}
	if handoff && t.Name != "update_notifications" {
		s += "本人提交的操作仅用 get_operation 查进度。"
	}
	if hasRight(t, "A.leave") || hasRight(t, "A.delete") {
		s += "断线先查 get_operation。终止工作区资格后可能返回 401，结果未明请本人核对，勿重试。"
	} else {
		s += "结果未明只查 get_operation，勿重发。"
	}
	return s
}

func selectorGuidance(t domain.Tool, selector, prefix string) string {
	byMode := map[domain.Confirmation][]string{}
	for _, b := range t.Branches {
		// N.mark_all shares action=read and has its own explicit_all guidance.
		if b.Right != "N.mark_all" && strings.HasPrefix(b.Right, prefix) {
			byMode[b.Confirmation] = append(byMode[b.Confirmation], b.Input[selector].Options...)
		}
	}
	var parts []string
	for _, group := range []struct {
		mode  domain.Confirmation
		label string
	}{
		{domain.Read, "只读"}, {domain.Write, "写入"}, {domain.Approve, "须本人批准"},
		{domain.Reauthenticate, "须本人验证并批准"}, {domain.Handoff, "须本人提交"}, {domain.SensitiveHandoff, "须本人验证并由本人提交"},
	} {
		if names := byMode[group.mode]; len(names) > 0 {
			parts = append(parts, selector+"="+strings.Join(names, "、")+" "+group.label)
		}
	}
	if len(parts) == 0 {
		return ""
	}
	return strings.Join(parts, "，") + "。"
}
