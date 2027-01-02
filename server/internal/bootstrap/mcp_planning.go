package bootstrap

import (
	"context"
	"encoding/json"
	"errors"

	"slices"
	"strings"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/mcp"
	"github.com/open-nerve/NerveProject/server/internal/modules/planning"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

type planArgs = map[string]any
type planResult = mcp.OperationPlan

func argText(a planArgs, key string) string { v, _ := a[key].(string); return v }
func planAnswer(summary string, data planArgs) mcp.Answer {
	return mcp.Answer{Status: "ok", Summary: summary, Data: data}
}
func planProblem(q mcp.Query, err error) (planResult, mcp.Answer, error) {
	var problem *shared.Error
	if errors.Is(err, shared.ErrNotVisible) || errors.As(err, &problem) {
		if problem != nil && (problem.Kind == shared.KindInvalid || problem.Kind == shared.KindConflict) {
			return planResult{}, q.PlanningFailure("invalid_plan"), nil
		}
		return planResult{}, q.PlanningFailure("missing"), nil
	}
	return planResult{}, mcp.Answer{}, err
}
func (c composition) preparePlanning(ctx context.Context, q mcp.Query) (planResult, mcp.Answer, error) {
	ctx = q.PersonalScope(ctx)
	switch q.Tool {
	case "display_preferences":
		return c.preparePreferences(ctx, q)
	case "use_view", "save_view":
		return c.prepareViews(ctx, q)
	case "organize_shortcuts":
		return c.prepareShortcuts(ctx, q)
	case "plan_overview":
		return c.planOverview(ctx, q)
	case "manage_cycle", "manage_module", "manage_web_links", "transfer_cycle":
		return c.maintenance(ctx, q)
	}
	return planProblem(q, shared.ErrNotVisible)
}
func (c composition) planOverview(ctx context.Context, q mcp.Query) (planResult, mcp.Answer, error) {
	kind := argText(q.Args, "kind")
	if q.Args["include"] == "links" && q.Args["plan"] == nil {
		return planResult{}, mcp.Answer{Status: "needs_input", Code: "invalid_filter", Summary: q.Text(
			"查模块网址须传 plan。先省略 include 查列表，再复制所选模块的 ref。",
			"Module links require plan. Omit include to list modules first, then copy the selected module's ref.",
		)}, nil
	}
	if q.Args["plan"] != nil && q.Args["cursor"] != nil {
		return planResult{}, mcp.Answer{Status: "needs_input", Code: "invalid_cursor", Summary: q.Text(
			"查计划详情请省略 cursor。列表续页请原样使用上页的 next.arguments。",
			"Omit cursor for plan details. For the next list page, reuse the previous next.arguments unchanged.",
		)}, nil
	}
	p, ok := q.Project(argText(q.Args, "project"), q.Right)
	if !ok || q.Right != "R."+kind {
		return planProblem(q, shared.ErrNotVisible)
	}
	dir := mcpDirectory{c}
	f, err := dir.Settings(ctx, p.ID)
	if err != nil {
		return planProblem(q, err)
	}
	if f.Archived || !f.Member {
		return planProblem(q, shared.ErrNotVisible)
	}
	archived := q.Args["archived"] == true
	var id uuid.UUID
	if raw := argText(q.Args, "plan"); raw != "" {
		var problem mcp.Answer
		_, id, problem, err = q.PlanTarget(ctx, dir, kind, raw, p.ID)
		if err != nil || problem.Status != "" {
			return planResult{}, problem, err
		}
	} else if !archived && (kind == "cycle" && !f.Cycles || kind == "module" && !f.Modules) {
		return planResult{}, mcp.Answer{Status: "failed", Code: "feature_disabled", Summary: q.Text(
			"该项目没有开启活动计划列表。可用已知引用查详情或查看归档。",
			"Active plan listing is disabled for this project. Use a known reference for details or view archived plans.",
		)}, nil
	}
	rows, err := c.live.planning.Plans(ctx, p.ID, kind, archived, id)
	if err != nil {
		return planProblem(q, err)
	}
	items := []planArgs{}
	for _, row := range rows {
		item := planArgs{"name": row.Name, "status": row.Status, "archived": row.Archived, "revision": row.Revision, "ref": q.Ref(kind, p.ID, row.ID), "live": row.Live}
		if row.Start != nil {
			item["start"] = row.Start.String()
		}
		if row.End != nil {
			if kind == "module" {
				item["due"] = row.End.String()
			} else {
				item["end"] = row.End.String()
			}
		}
		if row.Snapshot != nil && !p.OwnOnly {
			item["snapshot"] = row.Snapshot
		}
		if id != uuid.Nil() {
			item["description"] = row.Description
			if kind == "module" {
				ids := slices.Clone(row.Members)
				if row.Lead != nil {
					ids = append(ids, *row.Lead)
				}
				names, err := q.ModuleMemberNames(ctx, dir, p, ids)
				if err != nil {
					return planProblem(q, err)
				}
				if names != nil {
					person := func(id uuid.UUID) planArgs {
						return planArgs{"ref": q.Ref("assign", p.ID, id), "name": names[id]}
					}
					members := []planArgs{}
					for _, m := range row.Members {
						if _, ok := names[m]; ok {
							members = append(members, person(m))
						}
					}
					item["members"] = members
					if len(members) != len(row.Members) {
						item["members_truncated"] = true
					}
					if row.Lead != nil {
						if _, ok := names[*row.Lead]; ok {
							item["lead"] = person(*row.Lead)
						}
					}
				}
				if q.Args["include"] == "all" || q.Args["include"] == "links" {
					links := []planArgs{}
					for _, l := range row.Links {
						links = append(links, planArgs{"ref": q.Ref("module_link", p.ID, l.ID), "url": l.URL, "title": l.Title})
					}
					item["links"] = links
				}
			}
			return planResult{}, planAnswer(q.Text(
				"已按当前权限核对计划详情。live 为实时统计，snapshot 仅在可见且已冻结时提供。",
				"Plan details reflect current permissions. live shows current counts. snapshot appears only when frozen and visible.",
			), item), nil
		}
		items = append(items, item)
	}
	return planResult{}, q.ChoicePage(items, []any{p.ID, archived, rows}), nil
}

func (c composition) maintenance(ctx context.Context, q mcp.Query) (planResult, mcp.Answer, error) {
	cmd, problem, err := q.PlanInput(ctx, mcpDirectory{c})
	if err != nil || problem.Status != "" {
		return planResult{}, problem, err
	}
	x := planning.PlanCommand(cmd)
	effect, err := c.live.planning.InspectPlan(ctx, x)
	if err != nil {
		return planProblem(q, err)
	}
	raw, err := json.Marshal(cmd)
	if err != nil {
		return planProblem(q, err)
	}
	s := mcp.NativeStep{Area: "planning", Payload: raw, Workspace: q.Workspace, Project: x.Project, Resource: x.ID, Right: q.Right}
	impact := planImpact(effect)
	summary, private, err := q.PlanSummary(ctx, mcpDirectory{c}, cmd, mcp.PlanReview{
		Name: effect.Name, To: effect.OtherName, Count: effect.Count, Freeze: effect.Freeze,
		OldMembers: effect.OldMembers, OldLead: effect.OldLead, OldURL: effect.OldURL,
		LinkCreated: effect.LinkCreated, LinkCount: effect.LinkCount,
	})
	if err != nil {
		return planProblem(q, err)
	}
	plan, problem, err := q.PlanningStep(s, impact, summary, cmd.Action == "update_module" && cmd.Members != nil)
	if len(plan.Steps) == 1 {
		plan.Steps[0].PrivateSummary = private
	}
	return plan, problem, err
}
func planImpact(x planning.PlanEffect) mcp.NativeImpact {
	return mcp.NativeImpact{Stamp: x.Stamp, Count: x.Count, Changed: x.Changed, Users: x.Users}
}

type guardedChange struct {
	inspect func(context.Context) (mcp.NativeImpact, error)
	execute func(context.Context) (mcp.NativeReceipt, error)
}

func (c composition) applyPlanning(ctx context.Context, s mcp.NativeStep, h mcp.NativeHooks) (mcp.NativeReceipt, error) {
	if s.Area != "planning" || s.Expected == "" || h.Protect == nil || h.Receipt == nil {
		return mcp.NativeReceipt{}, shared.ErrNotVisible
	}
	op, err := c.planningChange(ctx, s)
	if err != nil {
		return mcp.NativeReceipt{}, err
	}
	var result mcp.NativeReceipt
	err = c.tx.requests.WithinTx(ctx, func(ctx context.Context) error {
		protected := false
		ctx = shared.WithDelegatedChange(ctx, func(ctx context.Context) error {
			if protected {
				return shared.ErrNotVisible
			}
			i, err := op.inspect(ctx)
			if err != nil {
				return err
			}
			if i.Stamp != s.Expected {
				return mcp.ErrOperationState
			}
			if err := h.Protect(ctx, i); err != nil {
				return err
			}
			fresh, err := op.inspect(ctx)
			if err != nil {
				return err
			}
			if fresh.Stamp != s.Expected {
				return mcp.ErrOperationState
			}
			protected = true
			return nil
		})
		r, err := op.execute(ctx)
		if err != nil {
			return err
		}
		if !protected {
			return shared.ErrNotVisible
		}
		if err := h.Receipt(ctx, r); err != nil {
			return err
		}
		result = r
		return nil
	})
	if err != nil {
		return mcp.NativeReceipt{}, err
	}
	return result, nil
}
func (c composition) planningChange(_ context.Context, s mcp.NativeStep) (guardedChange, error) {
	if strings.HasPrefix(s.Right, "N.view_") {
		return c.viewChange(s)
	}
	if s.Right == "N.set_preferences" {
		return c.preferencesChange(s)
	}
	if strings.HasPrefix(s.Right, "N.") {
		return c.shortcutChange(s)
	}
	var cmd planning.PlanCommand
	if json.Unmarshal(s.Payload, &cmd) != nil || s.Project != cmd.Project || s.Workspace != cmd.Workspace || s.Right != "P."+cmd.Action || cmd.ID != s.Resource {
		return guardedChange{}, shared.ErrNotVisible
	}
	var effect planning.PlanEffect
	return guardedChange{inspect: func(ctx context.Context) (mcp.NativeImpact, error) {
		var err error
		effect, err = c.live.planning.InspectPlan(ctx, cmd)
		return planImpact(effect), err
	}, execute: func(ctx context.Context) (mcp.NativeReceipt, error) {
		row, err := c.live.planning.ChangePlan(ctx, cmd)
		if err != nil {
			return mcp.NativeReceipt{}, err
		}
		out := mcp.NativeReceipt{Project: s.Project, Resource: row.ID, Changed: effect.Changed, Count: effect.Count}
		if cmd.Action == "transfer" {
			if row.Moved != effect.Count || row.Frozen != effect.Freeze {
				return mcp.NativeReceipt{}, mcp.ErrOperationState
			}
			out.Count, out.Events = row.Moved, row.Moved
			if row.Frozen {
				out.Fields = []string{"snapshot_changed"}
			}
		} else if out.Changed && !strings.HasSuffix(cmd.Action, "link") {
			out.Events = 1
		}
		return out, nil
	}}, nil
}
