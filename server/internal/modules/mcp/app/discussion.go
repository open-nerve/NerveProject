package app

import (
	"context"
	"uuid"
)

func (b *issueBuilder) discuss(ctx context.Context) {
	a := b.q.Args
	host := "issue"
	switch b.q.Right {
	case "W.link", "W.edit_link", "W.delete_link":
		host = "parent"
	}
	t := b.target(ctx, host, false)
	if b.blocked() {
		return
	}
	s := NativeStep{Right: b.q.Right, Revision: arg(a, "revision"), Text: arg(a, "text"), URL: arg(a, "url"), Reaction: arg(a, "reaction")}
	switch s.Right {
	case "D.edit", "D.delete", "W.delete_link":
		b.plan.HighRisk = true
	case "D.add":
		for _, raw := range names(a["attachment_refs"]) {
			project, id, ok := b.q.Resolve("file", raw)
			if !ok || project != t.project.ID || id == uuid.Nil() || !t.project.Keys["F.bind"] {
				b.reject(Missing())
				return
			}
			s.Attachments = append(s.Attachments, id)
		}
		s.Mentions = b.resolveList(ctx, t.project, "mention", names(a["mentions"]))
	case "W.edit_link", "W.link", "D.subscribe", "D.unsubscribe", "D.react", "D.unreact":
	default:
		b.reject(Missing())
		return
	}
	for _, kind := range []string{"comment", "link"} {
		if raw := arg(a, kind+"_ref"); raw != "" {
			project, id, ok := b.q.Resolve(kind, raw)
			if !ok || project != t.project.ID || id == uuid.Nil() {
				b.reject(Missing())
				return
			}
			s.Resource = id
		}
	}
	action := map[string]string{
		"D.add": "留言", "D.edit": "修改评论", "D.delete": "删除评论", "D.subscribe": "关注", "D.unsubscribe": "取消关注",
		"D.react": "添加回应", "D.unreact": "移除回应", "W.link": "添加网址", "W.edit_link": "修改网址", "W.delete_link": "删除网址",
	}
	b.add(ctx, t, s, action[s.Right])
}
