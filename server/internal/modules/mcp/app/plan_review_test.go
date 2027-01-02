package app

import (
	"strings"
	"testing"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/mcp/domain"
)

func TestPlanningReviewIdentifiesTheProjectAndMembers(t *testing.T) {
	ctx, q, dir := sampleDirectory(t)
	q.Projects[0].Keys = domain.Released().Choices()
	a, b := dir.members[0].Account, dir.members[1].Account
	cmd := PlanChange{Action: "update_module", Project: q.Projects[0].ID, Members: &[]uuid.UUID{b}, Lead: &b}
	before := PlanReview{Name: "QA", OldMembers: []uuid.UUID{a, q.User}, OldLead: &a}
	summary, _, err := q.PlanSummary(ctx, dir, cmd, before)
	if err != nil {
		t.Fatal(err)
	}
	for _, expected := range []string{"WEB", "QA", "林晓", "林雨", "负责人", "完整成员", "不可见"} {
		if !strings.Contains(summary, expected) {
			t.Errorf("missing %s in %s", expected, summary)
		}
	}
	if strings.Contains(summary, "@") || strings.Contains(summary, "访客") || strings.Contains(summary, q.User.String()) {
		t.Error("disclosed unavailable member")
	}
	cmd.Members, cmd.Lead = &[]uuid.UUID{}, nil
	summary, _, err = q.PlanSummary(ctx, dir, cmd, before)
	if err != nil || !strings.Contains(summary, "清空") || strings.Contains(summary, "负责人") {
		t.Fatal("ambiguous change", summary, err)
	}
	for _, key := range []string{"R.assign", "R.assign:query", "R.assign:purpose", "R.assign:project", "R.module:plan", "P.update_module"} {
		delete(q.Projects[0].Keys, key)
		reads := dir.reads
		if public, private, err := q.PlanSummary(ctx, dir, cmd, before); err == nil || public != "" || private != "" || dir.reads != reads {
			t.Errorf("read or disclosed membership without %s", key)
		}
		q.Projects[0].Keys[key] = true
	}
}

func TestModuleLinkReviewKeepsTheFullAddressPrivate(t *testing.T) {
	q := querySample(t)
	q.Projects[0].Keys = domain.Released().Choices()
	c := PlanChange{Project: q.Projects[0].ID, Action: "delete_link"}
	r := PlanReview{Name: "QA", OldURL: "https://docs.example.org/private?token=secret", LinkCreated: "2026-02-04T12:00:00Z"}
	preview, private, err := q.PlanSummary(t.Context(), nil, c, r)
	if err != nil || !strings.Contains(preview, "WEB") || !strings.Contains(preview, "docs.example.org") || !strings.Contains(preview, r.LinkCreated) ||
		strings.Contains(preview, "private") || strings.Contains(preview, "secret") || !strings.Contains(private, r.OldURL) {
		t.Fatal("module link target missing or preview leaked a private address", err)
	}
	for _, key := range []string{"R.module", "R.module:kind", "R.module:project", "R.module:plan", "R.module:include", "P.delete_link"} {
		delete(q.Projects[0].Keys, key)
		if public, owner, err := q.PlanSummary(t.Context(), nil, c, r); err == nil || public != "" || owner != "" {
			t.Errorf("disclosed module link without %s", key)
		}
		q.Projects[0].Keys[key] = true
	}
}
