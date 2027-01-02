package bootstrap

import (
	"context"
	"fmt"
	"slices"
	"strings"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/mcp"
)

func (c composition) briefPlanning(ctx context.Context, q mcp.Query, a *mcp.Answer) error {
	if q.Right != "R.brief_cycle" {
		return nil
	}
	ctx = q.PersonalScope(ctx)
	var pid uuid.UUID
	if raw := argText(q.Args, "project"); raw != "" {
		p, ok := q.Project(raw, q.Right)
		if !ok {
			*a = q.PlanningFailure("missing")
			return nil
		}
		pid = p.ID
	}
	p, id, problem, err := q.PlanTarget(ctx, mcpDirectory{c}, "cycle", argText(q.Args, "cycle"), pid)
	if err != nil || problem.Status != "" {
		*a = problem
		return err
	}
	if !p.Keys["R.cycle"] || q.Args["period"] != nil {
		*a = q.PlanningFailure("missing")
		return nil
	}
	q.Right = "R.cycle"
	q.Args = planArgs{"project": p.Identifier, "kind": "cycle", "plan": q.Ref("cycle", p.ID, id)}
	_, *a, err = c.planOverview(ctx, q)
	if err == nil && a.Status == "ok" {
		a.Data["project"], a.Data["focus"] = p.Identifier, "cycle"
		a.Summary = q.Text("按当前权限汇总本轮进度，工作项数量为实时可见统计。", "Progress reflects current access. Issue counts are live and limited to visible items.")
	}
	return err
}

func (c composition) planningProgress(ctx context.Context, q mcp.Query, r mcp.OperationRecord, a *mcp.Answer) error {
	if len(r.Receipts) != 1 || a.Data == nil {
		return nil
	}
	rc := r.Receipts[0]
	if len(rc.Resources) < 2 {
		return nil
	}
	parent, id := rc.Resources[0], rc.Resources[1]
	q.Projects = q.FullProjects()
	ctx = q.PersonalScope(ctx)
	if !strings.HasPrefix(rc.Code, "P.") {
		c.navigationProgress(ctx, q, rc.Code, parent, id, a)
		return nil
	}
	kind := "cycle"
	if strings.HasSuffix(rc.Code, "module") || strings.HasSuffix(rc.Code, "link") {
		kind = "module"
	}
	for _, p := range q.Projects {
		if p.ID != parent || !p.Keys[rc.Code] || !p.Keys["R."+kind] || !p.Keys["R."+kind+":plan"] || p.OwnOnly {
			continue
		}
		if strings.HasPrefix(rc.Code, "P.delete_") || strings.HasSuffix(rc.Code, "link") {
			continue
		}
		f, err := (mcpDirectory{c}).Settings(ctx, p.ID)
		if err != nil || !f.Member || f.Archived {
			continue
		}
		rows, err := c.live.planning.Plans(ctx, p.ID, kind, false, id)
		if err != nil || len(rows) != 1 {
			continue
		}
		row := rows[0]
		a.Data["ref"], a.Data["revision"] = q.Ref(kind, p.ID, id), row.Revision
		if rc.Code == "P.transfer" {
			frozen := slices.Contains(rc.Fields, "snapshot_changed")
			a.Data["moved"], a.Data["snapshot_changed"] = rc.Count, frozen
			a.Summary = fmt.Sprintf(q.Text("已核对结转，本次移动 %d 项。新建冻结快照为 %t。", "Transfer verified. Moved %d issues. New snapshot frozen: %t."), rc.Count, frozen)
		}
	}
	return nil
}
