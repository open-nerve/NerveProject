package app

import (
	"context"
	"encoding/json"
	"errors"
	"slices"

	"fmt"
	"net/url"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/shared"
)

type InboxFilter struct {
	Kind              string
	Read              *bool
	Archived, Snoozed bool
}
type InboxItem struct {
	ID, Project                               uuid.UUID
	At                                        time.Time
	Key, Title, After, Field, Excerpt, Sender string
	ReadAt, ArchivedAt, SnoozedTill           *time.Time
}
type InboxRead func(context.Context, string, InboxFilter, string, int) ([]InboxItem, bool, error)
type inboxPosition struct {
	// Preserve presence, including explicit false and kind=both. The
	// normalized native filter no longer records which grants were used.
	Input object
	After [2]string
}

func (q Query) resumeInbox(pos *inboxPosition) bool {
	return len(q.Args) == 1 && q.Resume("inbox", arg(q.Args, "cursor"), pos) && pos.Input != nil
}

func inboxFilter(args object) (InboxFilter, bool) {
	f := InboxFilter{Kind: arg(args, "kind"), Archived: args["archived"] == true, Snoozed: args["snoozed"] == true}
	switch f.Kind {
	case "":
		f.Kind = "both"
	case "other":
		f.Kind = "all"
	case "both", "all", "mentions":
	default:
		return f, false
	}
	if r, ok := args["read"].(bool); ok {
		f.Read = &r
	}
	return f, !f.Archived || !f.Snoozed
}
func newerInbox(a, b InboxItem) bool {
	return a.At.After(b.At) || a.At.Equal(b.At) && a.ID.Compare(b.ID) > 0
}

// The native tabs are disjoint. Advance only the source whose row actually
// fits in this answer, including when we stop for the output byte budget.
func Notifications(ctx context.Context, q Query, counts [2]int, read InboxRead) (Answer, error) {
	const limit = 10
	pos := inboxPosition{Input: q.Args}
	if _, given := q.Args["cursor"]; given {
		pos = inboxPosition{}
		if !q.resumeInbox(&pos) {
			return Invalid("invalid_cursor", q.Text(
				"下一页只传 cursor，不重复筛选条件。游标失效时请从第一页重新查看。",
				"Send only cursor for the next page. If it expires, start again from the first page.",
			)), nil
		}
	} else if pos.Input == nil {
		pos.Input = object{}
	}
	filter, ok := inboxFilter(pos.Input)
	if !ok {
		return Invalid("invalid_filter", q.Text("归档和暂缓不能同时选择。", "Do not combine archived and snoozed.")), nil
	}
	tabs := [2]string{"all", "mentions"}
	var pages [2][]InboxItem
	var more [2]bool
	for i, tab := range tabs {
		if filter.Kind != "both" && filter.Kind != tab {
			continue
		}
		rows, hasMore, err := read(ctx, tab, filter, pos.After[i], limit)
		if err != nil {
			return q.detailFailure(err)
		}
		pages[i], more[i] = rows, hasMore
	}
	msg := fmt.Sprintf(q.Text(
		"普通未读 %d，提及未读 %d。未自动标读。迟到事件请刷新首屏查看。",
		"Unread: %d general, %d mentions. Nothing was marked as read. Refresh the first page to see late arrivals.",
	), counts[0], counts[1])
	var items []object
	a := Success(msg, object{"unread": object{"all": counts[0], "mentions": counts[1]}, "items": []object{}, "url": q.Issuer + "/" + url.PathEscape(q.Slug) + "/notifications"})
	for len(items) < limit && (len(pages[0])+len(pages[1]) > 0) {
		idx := 0
		if len(pages[0]) == 0 || len(pages[1]) > 0 && newerInbox(pages[1][0], pages[0][0]) {
			idx = 1
		}
		item := pages[idx][0]
		pages[idx] = pages[idx][1:]
		if item.After == "" || item.ID == uuid.Nil() {
			return q.Missing(), nil
		}
		row := object{"key": item.Key, "name": shortName(item.Title), "kind": tabs[idx], "ref": q.Ref("notification", item.Project, item.ID),
			"at": item.At, "field": item.Field, "sender": item.Sender, "read": item.ReadAt != nil}
		if item.Excerpt != "" {
			row["excerpt"] = shortName(item.Excerpt)
		}
		if item.ReadAt != nil {
			row["read_at"] = item.ReadAt
		}
		if item.ArchivedAt != nil {
			row["archived_at"] = item.ArchivedAt
		}
		if item.SnoozedTill != nil {
			row["snoozed_till"] = item.SnoozedTill
		}
		pos.After[idx] = item.After
		prev := a.Next
		a.Next = nil
		a.Truncated = false
		if len(pages[0])+len(pages[1]) > 0 || more[0] || more[1] {
			args := object{"cursor": q.Cursor("inbox", pos)}
			if q.canReadPage(uuid.Nil(), args) {
				a.Next = &Next{Tool: q.Tool, Arguments: args}
			} else {
				a.Truncated = true
			}
		}
		items = append(items, row)
		a.Data["items"] = items
		if _, _, err := q.Render(a, 4096); err != nil {
			if len(items) == 1 {
				return Answer{}, err
			}
			a.Next = prev
			a.Truncated = prev == nil
			a.Data["items"] = items[:len(items)-1]
			break
		}
	}
	return a, nil
}

type InboxChange struct {
	ID    uuid.UUID
	Right string
	Until *time.Time
}
type InboxEffect struct {
	Project, Workspace uuid.UUID
	Stamp, Key         string
	Changed            bool
}
type InboxInspect func(context.Context, InboxChange) (InboxEffect, error)
type InboxSelection struct {
	Kind              string
	Archived, Snoozed bool
	Scope             string
}

func NotificationScope(q Query) string {
	type ceiling struct {
		ID      uuid.UUID
		Epoch   int64
		OwnOnly bool
	}
	var rows []ceiling
	if !q.AllProjects {
		return ""
	}
	for _, p := range q.FullProjects() {
		if !p.Keys["N.mark_all"] {
			return ""
		}
		rows = append(rows, ceiling{p.ID, p.Epoch, p.OwnOnly})
	}
	if len(rows) == 0 {
		return ""
	}
	slices.SortFunc(rows, func(a, b ceiling) int { return a.ID.Compare(b.ID) })
	data, _ := json.Marshal(rows)
	return digestBytes(data)
}

func planWholeInbox(q Query) (OperationPlan, Answer, error) {
	f, ok := inboxFilter(q.Args)
	scope := NotificationScope(q)
	if !ok || arg(q.Args, "action") != "read" || q.Args["explicit_all"] != true || arg(q.Args, "kind") == "" || scope == "" || len(q.Projects) != len(q.FullProjects()) {
		return OperationPlan{}, Invalid("explicit_selection", q.Text(
			"整栏标读仅限整区授权。请选择消息栏并由本人在页面发起。",
			"Marking an entire tab as read requires workspace-wide access. Select a tab and ask the user to start the action on the page.",
		)), nil
	}
	filter := InboxSelection{f.Kind, f.Archived, f.Snoozed, scope}
	data, _ := json.Marshal(filter)
	command := NativeStep{Area: "notifications", Right: "N.mark_all", Workspace: q.Workspace, Payload: data}
	impact := NativeImpact{Users: []uuid.UUID{q.User}, Stamp: digestBytes(data), Changed: true}
	tab := map[string]string{
		"both":     q.Text("普通和提及两栏", "General and mentions tabs"),
		"all":      q.Text("普通栏（不含提及）", "General tab excluding mentions"),
		"mentions": q.Text("提及栏", "Mentions tab"),
	}[f.Kind]
	state := q.Text("未归档且未暂缓", "Neither archived nor snoozed")
	if f.Archived {
		state = q.Text("已归档", "Archived")
	} else if f.Snoozed {
		state = q.Text("暂缓中", "Snoozed")
	}
	summary := fmt.Sprintf(q.Text(
		"标为已读 · %s · %s · 仅本人的 %d 个项目。本人发起后分批提交，跳过已锁消息。已提交的批次不会回滚。",
		"Mark as read · %s · %s · Only my notifications across %d projects. The user starts the action. Batches skip locked messages. "+
			"Committed batches cannot be rolled back.",
	), tab, state, len(q.FullProjects()))
	step, err := PersonalStep(q, command, impact, "notifications", summary)
	if err != nil {
		failure, cause := q.detailFailure(err)
		return OperationPlan{}, failure, cause
	}
	return OperationPlan{Approval: true, External: true, Steps: []PlannedStep{step}}, Answer{}, nil
}
func futureInboxTime(input string, now time.Time) (time.Time, bool) {
	t, err := time.Parse(time.RFC3339Nano, input)
	return t, err == nil && t.After(now)
}

func PlanNotifications(ctx context.Context, q Query, inspect InboxInspect) (OperationPlan, Answer, error) {
	var empty OperationPlan
	if q.Right == "N.mark_all" {
		return planWholeInbox(q)
	}
	refs := names(q.Args["refs"])
	if len(refs) < 1 || len(refs) > 20 {
		return empty, Invalid("invalid_count", q.Text("请选择 1 至 20 条消息。", "Select 1 to 20 notifications.")), nil
	}
	label := map[string]string{
		"N.read_one":  q.Text("标读", "Mark as read"),
		"N.unread":    q.Text("恢复未读", "Mark as unread"),
		"N.archive":   q.Text("归档", "Archive"),
		"N.unarchive": q.Text("恢复归档", "Unarchive"),
		"N.snooze":    q.Text("暂缓", "Snooze"),
		"N.unsnooze":  q.Text("取消暂缓", "Unsnooze"),
	}[q.Right]
	if label == "" {
		return empty, q.Missing(), nil
	}
	var until *time.Time
	if q.Right == "N.snooze" {
		t, valid := futureInboxTime(arg(q.Args, "until"), q.Now)
		if !valid {
			return empty, Invalid("invalid_until", q.Text(
				"请提供未来的提醒时间，含时区，例如按本地时区换算的 RFC 3339 时间。",
				"Provide a future reminder time with a time zone, for example an RFC 3339 timestamp with a local offset.",
			)), nil
		}
		until = &t
		label += q.Text("至 ", " until ") + t.Format(time.RFC3339Nano)
	}
	seen := map[uuid.UUID]bool{}
	plan := OperationPlan{Approval: len(refs) > 1}
	for _, raw := range refs {
		project, id, ok := q.Resolve("notification", raw)
		if !ok || id == uuid.Nil() || seen[id] || !slices.ContainsFunc(q.Projects, func(p Project) bool { return p.ID == project && p.Keys[q.Right] }) {
			return empty, q.Missing(), nil
		}
		seen[id] = true
		input := InboxChange{ID: id, Right: q.Right, Until: until}
		fact, err := inspect(q.Scoped(ctx, q.Right), input)
		if err != nil {
			var bad *shared.Error
			if errors.As(err, &bad) && bad.Kind == shared.KindInvalid {
				return empty, Invalid("invalid_change", q.Text("请核对提醒时间和消息状态。", "Check the reminder time and notification status.")), nil
			}
			failure, cause := q.detailFailure(err)
			return empty, failure, cause
		}
		if fact.Project != project || fact.Workspace != q.Workspace {
			return empty, q.Missing(), nil
		}
		data, _ := json.Marshal(input)
		command := NativeStep{Area: "notifications", Right: q.Right, Resource: id, Workspace: q.Workspace, Project: project, Payload: data}
		impact := NativeImpact{Users: []uuid.UUID{q.User}, Stamp: fact.Stamp, Changed: fact.Changed, Count: 1}
		summary := label + " · " + reviewText(fact.Key)
		if !fact.Changed {
			summary += q.Text(" · 当前无变更", " · No current change")
		}
		step, err := PersonalStep(q, command, impact, "notification", summary)
		if err != nil {
			failure, cause := q.detailFailure(err)
			return empty, failure, cause
		}
		plan.Steps = append(plan.Steps, step)
	}
	return plan, Answer{}, nil
}
