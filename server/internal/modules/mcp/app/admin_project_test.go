package app

import (
	"context"
	"strings"
	"testing"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/shared"
)

type projectReviewPort struct{ err error }

func (p projectReviewPort) CheckProjectCommand(context.Context, NativeStep) (ProjectCheck, error) {
	return ProjectCheck{}, p.err
}
func (p projectReviewPort) Names(_ context.Context, ids []uuid.UUID) (map[uuid.UUID]PersonProfile, error) {
	return map[uuid.UUID]PersonProfile{ids[0]: {Display: "小夏"}}, nil
}

func TestAdminApprovalExplainsRolesAndEffects(t *testing.T) {
	var b projectPlanner
	b.ports = projectReviewPort{}
	b.q.User = uuid.NewV7()
	description := func(right string, c ProjectCommand) string {
		return b.describe(t.Context(), ProjectPayload{Command: c}, NativeStep{Right: right}, ProjectCheck{JoinRole: shared.RoleMember, ActiveMembers: 3})
	}
	for _, tc := range []struct{ right, impact string }{
		{"J.join", "成员"}, {"J.archive", "只读"}, {"J.unarchive", "恢复写入"},
	} {
		if !strings.Contains(description(tc.right, ProjectCommand{}), tc.impact) {
			t.Errorf("%s missing impact", tc.right)
		}
	}
	if strings.Contains(description("J.create", ProjectCommand{Lead: b.q.User, SetLead: true}), "同时新增") {
		t.Error("self lead double counted")
	}
	if !strings.Contains(description("J.update", ProjectCommand{Identifier: "UPDATED"}), "旧编号") {
		t.Error("missing rename impact")
	}
}

func TestAdminStateRefusalsSuggestSpecificCorrections(t *testing.T) {
	for _, tc := range []struct{ reason, action string }{{"state_in_use", "归档"}, {"state_default", "默认"}, {"state_last_in_group", "同组"}} {
		b := projectPlanner{ports: projectReviewPort{err: shared.NewError(shared.KindConflict, "project."+tc.reason, "untrusted detail")}}
		c := ProjectCommand{Kind: "state", Right: "J.delete_workflow"}
		b.addProject(t.Context(), Project{}, ProjectPayload{Command: c}, NativeStep{})
		if b.problem.Status != "needs_input" || !strings.Contains(b.problem.Summary, tc.action) || strings.Contains(b.problem.Summary, "untrusted") {
			t.Errorf("unhelpful %s refusal", tc.reason)
		}
	}
}

func TestProjectAdminDeleteChecksEveryProject(t *testing.T) {
	var b projectPlanner
	b.q.AllProjects = true
	b.q.Right = "J.delete"
	b.q.Args = object{"project": "WEB"}
	b.q.Projects = []Project{{ID: uuid.NewV7(), Identifier: "WEB", Keys: map[string]bool{"J.delete": true, "X.project": true, "R.issue": true, "R.issue:issue": true}}}
	b.ports = projectReviewPort{err: shared.NewError(shared.KindConflict, "test.reached", "must not read hidden impacts")}
	for _, other := range []Project{
		{ID: uuid.NewV7(), Identifier: "OPS", OwnOnly: true, Keys: map[string]bool{"R.issue": true, "R.issue:issue": true}},
		{ID: uuid.NewV7(), Identifier: "OPS", Keys: map[string]bool{"R.issue": true}},
	} {
		b.problem = Answer{}
		b.q.unfiltered = []Project{b.q.Projects[0], other}
		b.existing(t.Context())
		if b.problem.Code != b.q.Missing().Code {
			t.Fatal("project cascade reached native preview for an incomplete grant")
		}
	}
}
