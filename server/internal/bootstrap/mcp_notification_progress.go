package bootstrap

import (
	"context"
	"fmt"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/identity"
	"github.com/open-nerve/NerveProject/server/internal/modules/mcp"
	"github.com/open-nerve/NerveProject/server/internal/modules/notification"
)

// Reconstruct committed counts only from immutable batch evidence. A
// subsequent read of the inbox never changes the attributed count.
func markProgress(rows []notification.MarkEvidence) ([]identity.HandoffProgress, bool) {
	if len(rows) == 0 {
		return nil, false
	}
	tabs := []string{rows[0].Kind}
	if rows[0].Kind == "both" {
		tabs = []string{"all", "mentions"}
	}
	var out []identity.HandoffProgress
	done := true
	for _, tab := range tabs {
		p := identity.HandoffProgress{Kind: tab}
		for _, row := range rows {
			if row.Tab == tab {
				p.Marked, p.Batches, p.Finished = row.Marked, row.Batches, row.Finished
			}
		}
		done = done && p.Finished
		out = append(out, p)
	}
	return out, done
}
func (c composition) readMarks(ctx context.Context, q mcp.Query, r mcp.OperationRecord) ([]identity.HandoffProgress, bool, error) {
	rows, err := c.notification.PersonalEvidence(ctx, q.User, []uuid.UUID{r.ID}, c.businessClock.Now())
	if err != nil || len(rows) == 0 {
		return nil, false, err
	}
	first := rows[0]
	if (mcp.Contracts{}).NotificationScope(q) != first.Scope {
		return nil, false, nil
	}
	out, done := markProgress(rows)
	q.Projects = q.FullProjects()
	if len(q.Allowed("N.inbox")) == len(q.Projects) {
		check := notification.MarkRequest{Workspace: q.Workspace, Slug: q.Slug, Kind: first.Kind, Archived: first.Archived, Snoozed: first.Snoozed}
		if n, err := c.live.notification.RemainingPersonal(q.Scoped(ctx, "N.inbox"), check); err == nil {
			for i, p := range out {
				if count, ok := n[p.Kind]; ok {
					out[i].Remaining = &count
				}
			}
		}
	}
	return out, done, nil
}

func (c composition) notificationProgress(ctx context.Context, q mcp.Query, r mcp.OperationRecord, a *mcp.Answer) error {
	if r.Tool != "update_notifications" || !r.External || r.Binding != q.Binding || r.Status == "approval_required" || r.Status == "prepared" {
		return nil
	}
	facts, done, err := c.readMarks(ctx, q, r)
	if err != nil || len(facts) == 0 {
		return err
	}
	var items []map[string]any
	total := 0
	for _, p := range facts {
		f := map[string]any{"kind": p.Kind, "marked": p.Marked, "batches": p.Batches, "finished": p.Finished}
		if p.Remaining != nil {
			f["remaining"] = *p.Remaining
		} else {
			f["unverified"] = "remaining_not_verified"
		}
		items = append(items, f)
		total += p.Marked
	}
	a.Data["notifications"] = items
	a.Summary = fmt.Sprintf(q.Text(
		"本次已提交标读 %d 条。剩余按栏另计，可能有锁定或迟到消息。",
		"Marked %d notifications as read. Remaining counts are per tab and may include locked or late arrivals.",
	), total)
	if !done && (r.Status == "unknown" || r.Status == "failed") {
		a.Status, a.Code, a.Next = "partial", "incomplete_batches", nil
		a.Summary += q.Text("部分批次未完成。请本人重新查看当前范围，不能继续原操作。", " Some batches did not finish. Ask the user to review the current scope. The original operation cannot continue.")
	}
	return nil
}

func (o operationReviews) appendMarkProgress(ctx context.Context, user uuid.UUID, marks []uuid.UUID, items []identity.ApprovalRecord, now time.Time) error {
	all, err := o.notification.PersonalEvidence(ctx, user, marks, now)
	if err != nil {
		return err
	}
	byID := map[uuid.UUID][]notification.MarkEvidence{}
	for _, r := range all {
		byID[r.Operation] = append(byID[r.Operation], r)
	}
	for i, item := range items {
		if facts, done := markProgress(byID[item.ID]); len(facts) > 0 {
			items[i].Notifications = facts
			if !done && (item.Status == "unknown" || item.Status == "failed") {
				items[i].Status = "partial"
			}
		}
	}
	return nil
}
