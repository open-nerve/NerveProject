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
				b.reject(b.q.Missing())
				return
			}
			s.Attachments = append(s.Attachments, id)
		}
		s.Mentions = b.resolveList(ctx, t.project, "mention", "mentions", names(a["mentions"]))
	case "W.edit_link", "W.link", "D.subscribe", "D.unsubscribe", "D.react", "D.unreact":
	default:
		b.reject(b.q.Missing())
		return
	}
	for _, kind := range []string{"comment", "link"} {
		if raw := arg(a, kind+"_ref"); raw != "" {
			project, id, ok := b.q.Resolve(kind, raw)
			if !ok || project != t.project.ID || id == uuid.Nil() {
				b.reject(b.q.Missing())
				return
			}
			s.Resource = id
		}
	}
	action := map[string]string{
		"D.add":         b.q.Text("留言", "Add comment"),
		"D.edit":        b.q.Text("修改评论", "Edit comment"),
		"D.delete":      b.q.Text("删除评论", "Delete comment"),
		"D.subscribe":   b.q.Text("关注", "Subscribe"),
		"D.unsubscribe": b.q.Text("取消关注", "Unsubscribe"),
		"D.react":       b.q.Text("添加回应", "Add reaction"),
		"D.unreact":     b.q.Text("移除回应", "Remove reaction"),
		"W.link":        b.q.Text("添加网址", "Add link"),
		"W.edit_link":   b.q.Text("修改网址", "Edit link"),
		"W.delete_link": b.q.Text("删除网址", "Delete link"),
	}
	b.add(ctx, t, s, action[s.Right])
}
