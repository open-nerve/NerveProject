package bootstrap

import (
	"context"
	"encoding/json"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/mcp"
	"github.com/open-nerve/NerveProject/server/internal/modules/notification"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

func (c composition) prepareNotifications(ctx context.Context, q mcp.Query) (mcp.OperationPlan, mcp.Answer, error) {
	mod := c.live.notification
	if q.Right != "N.inbox" {
		return (mcp.Contracts{}).PlanNotifications(ctx, q, func(ctx context.Context, input mcp.InboxChange) (mcp.InboxEffect, error) {
			effect, err := mod.InspectPersonal(ctx, notification.PersonalChange(input))
			return mcp.InboxEffect(effect), err
		})
	}
	var empty mcp.OperationPlan
	ctx = q.Scoped(ctx, q.Right)
	counts, err := mod.PersonalCounts(ctx, q.Slug)
	if err != nil {
		return empty, mcp.Answer{}, err
	}
	a, err := (mcp.Contracts{}).Notifications(ctx, q, counts, func(ctx context.Context, tab string, f mcp.InboxFilter, cursor string, limit int) ([]mcp.InboxItem, bool, error) {
		rows, more, err := mod.PersonalTab(ctx, q.Slug, tab, cursor, f.Read, f.Snoozed, f.Archived, limit)
		if err != nil {
			return nil, false, err
		}
		items := make([]mcp.InboxItem, len(rows))
		for i, row := range rows {
			items[i] = mcp.InboxItem(row)
		}
		return items, more, nil
	})
	return empty, a, err
}

func (c composition) applyNotifications(ctx context.Context, s mcp.NativeStep, h mcp.NativeHooks) (mcp.NativeReceipt, error) {
	var input notification.PersonalChange
	var result mcp.NativeReceipt
	actor, err := shared.RequireActor(ctx)
	if err != nil || s.Area != "notifications" || s.Right == "N.mark_all" || json.Unmarshal(s.Payload, &input) != nil || input.ID != s.Resource || input.Right != s.Right {
		return result, shared.ErrNotVisible
	}
	err = c.live.notification.ApplyPersonal(ctx, input, func(ctx context.Context, e notification.PersonalEffect) error {
		if e.Project != s.Project || e.Workspace != s.Workspace {
			return shared.ErrNotVisible
		}
		return h.Protect(ctx, mcp.NativeImpact{Stamp: e.Stamp, Users: []uuid.UUID{actor.UserID}, Changed: e.Changed})
	}, func(ctx context.Context, e notification.PersonalEffect) error {
		result = mcp.NativeReceipt{Project: e.Project, Resource: s.Resource, Changed: e.Changed}
		return h.Receipt(ctx, result)
	})
	return result, err
}

func (c composition) briefNotifications(ctx context.Context, q mcp.Query, a *mcp.Answer) error {
	if len(q.Allowed("N.inbox")) == 0 {
		return nil
	}
	if raw, selected := q.Args["project"].(string); selected {
		target, ok := q.Project(raw, q.Right)
		if !ok || !target.Keys["N.inbox"] {
			a.Data["mentions_omitted"] = "insufficient_scope"
			return nil
		}
		q.Projects = []mcp.Project{target}
	}
	if len(q.Allowed("N.inbox")) != len(q.Projects) {
		a.Data["mentions_omitted"] = "insufficient_scope"
		return nil
	}
	counts, err := c.live.notification.PersonalCounts(q.Scoped(ctx, "N.inbox"), q.Slug)
	if err != nil {
		return err
	}
	a.Data["unread_mentions"] = counts[1]
	return nil
}
