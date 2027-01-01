package app

import (
	"context"
	"slices"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/mcp/domain"
)

type pageDouble struct{ calls []FindRequest }

func (p *pageDouble) FindPage(_ context.Context, r FindRequest) (FoundPage, error) {
	p.calls = append(p.calls, r)
	out := FoundPage{Total: 50, After: "native"}
	for i := 0; i < r.Size; i++ {
		out.Items = append(out.Items, FoundItem{Project: r.Project, ID: uuid.NewV7(), Number: i + 1, Name: strings.Repeat("项", 112), UpdatedAt: time.Now()})
	}
	return out, nil
}
func TestFindRoutesAndBudget(t *testing.T) {
	q := querySample(t)
	c := domain.Released()
	q.Catalog = c.Project(c.Choices(), false)
	q.Tool = "find_issues"
	q.Projects[0].Keys = c.Choices()
	for _, bad := range []object{
		{"query": "x", "purpose": "parent"}, {"filters": object{"priority": []any{}}}, {"filters": object{"unapproved": "x"}}, {"query": "x", "source": "WEB-1"}, {"filters": object{"state_group": "done", "open": true}}, {"filters": object{"assignee": "me", "assignees": []any{"me"}}}, {"filters": object{"due": []any{"none", "2026-01-01"}}}, {"filters": object{"archived": true}}, {"cursor": "xx", "project": "WEB"}, {"profile": object{"relation": "assigned"}}, {"limit": 0.0, "query": "xx"}, {"filters": object{"priority": "high,urgent"}}, {"filters": object{"cycle": "none"}}, {"query": "xx", "limit": 26.0},
	} {
		b, ok := q.Match(q.Tool, bad)
		if !ok {
			continue
		}
		q.Args, q.Right = bad, b.Right
		port := &pageDouble{}
		a, e := Find(t.Context(), q, port)
		if len(port.calls) != 0 || e != nil || a.Status == "ok" {
			t.Error("forwarded invalid combination", bad)
		}
	}
	q.Args = object{"filters": object{"assignee": "me", "open": true, "due": []any{"2026-01-01..", "..2026-02-28"}}, "project": "WEB", "limit": 25.0}
	q.Right = "R.list"
	p := &pageDouble{}
	a, e := Find(t.Context(), q, p)
	if e != nil || a.Status != "ok" || a.Next == nil || len(p.calls) < 2 || a.Data["total"] != int64(50) {
		t.Fatal("no bounded continuation", e)
	}
	if _, _, err := q.Render(a, 4096); err != nil {
		t.Fatal(err)
	}
	last := p.calls[len(p.calls)-1]
	if last.Size >= 25 || !slices.Equal(last.Raw["target_date"], []string{"2026-01-01..", "..2026-02-28"}) || last.Raw["assignee_id"][0] != "me" {
		t.Fatal("lost native conditions")
	}
	q.Args = a.Next.Arguments
	if x, err := Find(t.Context(), q, p); err != nil || x.Status != "ok" || p.calls[len(p.calls)-1].Raw["cursor"][0] != "native" {
		t.Fatal("could not continue")
	}
	q.Version++
	if x, _ := Find(t.Context(), q, p); x.Status == "ok" {
		t.Fatal("continued on new grant")
	}
}

func TestNoContinuationWithoutField(t *testing.T) {
	q := querySample(t)
	c := domain.Released()
	keys := c.Choices()
	delete(keys, "R.list:cursor")
	q.Projects[0].Keys = keys
	q.Tool, q.Right, q.Args = "find_issues", "R.list", object{"filters": object{"open": true}, "project": "WEB"}
	q.Catalog = c.Project(keys, false)
	a, err := Find(t.Context(), q, new(pageDouble))
	if err != nil || !a.Truncated || a.Next != nil || a.Data["cursor"] != nil || strings.Contains(a.Summary, "还有下一页") {
		t.Fatal("unusable continuation")
	}
}
