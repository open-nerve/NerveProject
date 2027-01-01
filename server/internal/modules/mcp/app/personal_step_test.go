package app

import (
	"context"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/mcp/domain"
)

func TestPersonalStepCannotBorrowAuthority(t *testing.T) {
	q := querySample(t)
	q.Right = "B.update"
	p := q.Projects[0]
	p.Keys[q.Right] = true
	p.Epoch = 7
	q.Projects[0] = p
	s := NativeStep{Area: "intake", Right: q.Right, Workspace: q.Workspace, Project: p.ID}
	i := NativeImpact{Stamp: "bound"}
	if _, err := PersonalStep(q, s, i, "", "intent", uuid.NewV7()); err == nil {
		t.Fatal("unselected dependency")
	}
	a, err := PersonalStep(q, s, i, "", "intent")
	if err != nil || len(a.Limits) != 1 || a.Command.Expected != "bound" {
		t.Fatal("no frozen step", err)
	}
	if a.permitted(OperationScope{Limits: map[uuid.UUID]domain.Limit{p.ID: {Project: p.ID, Epoch: 8, Keys: p.Keys}}}) {
		t.Fatal("rejoined")
	}
	s.Project = uuid.Nil()
	if _, err := PersonalStep(q, s, i, "", "intent"); err == nil {
		t.Fatal("project grant reached workspace")
	}
	q.AllProjects = true
	if _, err := PersonalStep(q, s, i, "", "intent"); err != nil {
		t.Fatal(err)
	}
}

func TestHandoffCannotBeClaimedByAnAgent(t *testing.T) {
	q := querySample(t)
	q.Tool, q.Right, q.Args = "attach_file", "F.upload", object{"name": "some-document"}
	p := q.Projects[0]
	p.Keys["F.upload"] = true
	step, err := PersonalStep(q, NativeStep{Area: "files", Workspace: q.Workspace, Project: p.ID, Right: q.Right}, NativeImpact{Stamp: "abc"}, "", "waiting")
	if err != nil {
		t.Fatal(err)
	}
	q.Current.Projects = step.Limits
	r, err := q.freeze(OperationPlan{Approval: true, External: true, Steps: []PlannedStep{step}}, q.Box, "upload")
	if err != nil {
		t.Fatal(err)
	}
	r.Status = "prepared"
	r.Approval = &OperationApproval{UserID: q.User, ApprovedAt: q.Now, ExpiresAt: r.ExpiresAt}
	d := &opsDouble{r: r}
	e := OperationEngine{Store: d, Vault: q.Box, Now: func() time.Time { return q.Now }, CheckApproval: func(context.Context, OperationApproval) error { return nil }}
	for _, tool := range []string{"get_operation", "continue_operation"} {
		q.Tool, q.Right, q.Args = tool, "C.resume", object{"operation_ref": q.OperationReference(r.ID)}
		if tool == "get_operation" {
			q.Right = "C.receipt"
		}
		a, err := e.Run(t.Context(), q)
		if err != nil || a.Status != "pending" || a.Written || a.Data["handoff"] != "upload" || d.claims != 0 || a.Next != nil && a.Next.Tool == "continue_operation" {
			t.Error("handoff escapable", tool, a.Status, d.claims)
		}
	}
}

func TestCopyFromWorkspaceDraftBindsEveryProject(t *testing.T) {
	q := querySample(t)
	q.Right = "F.copy"
	p := q.Projects[0]
	p.Keys[q.Right] = true
	s := NativeStep{Area: "files", Right: q.Right, Workspace: q.Workspace, Project: p.ID}
	i := NativeImpact{Stamp: "proof"}
	if _, err := PersonalStep(q, s, i, "", "copy", uuid.Nil()); err == nil {
		t.Fatal("unscoped source accepted without complete access")
	}
	q.AllProjects = true
	q.Projects = append(q.Projects, Project{ID: uuid.NewV7(), Epoch: 2, Keys: p.Keys})
	step, err := PersonalStep(q, s, i, "", "copy", uuid.Nil())
	if err != nil || len(step.Limits) != len(q.Projects) {
		t.Fatal("incomplete frozen scope")
	}
	q.Current.Projects = step.Limits
	if !step.permitted(q.currentLimits()) {
		t.Fatal("original scope denied")
	}
	q.AllProjects = false
	if step.permitted(q.currentLimits()) {
		t.Fatal("old coverage used after project creation")
	}
	q.AllProjects = true
	q.Current.Projects = append(q.Current.Projects, domain.Limit{Project: uuid.NewV7(), Epoch: 5, Keys: p.Keys})
	if step.permitted(q.currentLimits()) {
		t.Fatal("newly accessible project inherited prior approval")
	}
}
