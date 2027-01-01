package app

import (
	"context"
	"errors"
	"fmt"
	"testing"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/mcp/domain"
)

type briefSpy struct {
	reads int
	fail  bool
}

func (s *briefSpy) ReadBrief(_ context.Context, in BriefRange) ([]BriefGroup, error) {
	s.reads++
	var out []BriefGroup
	for id := range in.Dates {
		out = append(out, BriefGroup{ProjectID: id, Total: 1, Overdue: 1, Evidence: []int32{7}})
	}
	if s.fail {
		return out, context.DeadlineExceeded
	}
	return out, nil
}

func TestBriefEvidenceAndPartialBudget(t *testing.T) {
	q := querySample(t)
	c := domain.Released()
	q.Tool, q.Right, q.Args = "get_brief", "R.mine", object{"focus": "mine"}
	q.Catalog = c.Project(c.Choices(), false)
	q.Projects = nil
	for i := range 42 {
		q.Projects = append(q.Projects, Project{ID: uuid.NewV7(), Timezone: "Pacific/Pago_Pago", Identifier: fmt.Sprintf("W%d", i), Keys: c.Choices()})
	}
	s := new(briefSpy)
	a, e := Brief(t.Context(), q, s)
	if e != nil || !a.Truncated || a.Next == nil || s.reads != 1 || a.Data["total"] != int64(42) {
		t.Fatal("missed evidence or queried per project", s.reads)
	}
	if _, _, err := q.Render(a, 4096); err != nil {
		t.Fatal(err)
	}
	s.fail = true
	a, e = Brief(t.Context(), q, s)
	if !errors.Is(e, context.DeadlineExceeded) || a.Status == "ok" || a.Data != nil {
		t.Fatal("partial data reported as complete")
	}
	q.Args["period"] = object{"start": "2026-03-01", "end": "2026-02-29"}
	a, e = Brief(t.Context(), q, s)
	if e != nil || a.Status != "needs_input" || s.reads != 2 {
		t.Fatal("invalid range reached store")
	}
}
