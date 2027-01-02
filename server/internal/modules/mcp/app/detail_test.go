package app

import (
	"context"
	"encoding/json"
	"strings"
	"testing"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/mcp/domain"
)

type detailFixture struct {
	item  DetailItem
	reads int
}

func (p *detailFixture) LoadIssue(context.Context, string, DetailTarget, bool) (DetailItem, error) {
	return p.item, nil
}

func (p *detailFixture) LoadSection(_ context.Context, _ uuid.UUID, _, after string, _ int) ([]DetailRow, bool, error) {
	p.reads++
	rows := []DetailRow{
		{ID: uuid.NewV7(), ProjectID: p.item.ProjectID, Author: "private@example.test", Position: "first"},
		{ID: uuid.NewV7(), ProjectID: p.item.ProjectID, Author: "  Ada  Lin ", Position: "second"},
	}
	return rows, after == "", nil
}

func detailSample(t *testing.T) (Query, *detailFixture) {
	t.Helper()
	q := querySample(t)
	q.Tool = "get_issue"
	q.Projects[0].Keys = domain.Released().Choices()
	return q, &detailFixture{item: DetailItem{
		ID: uuid.NewV7(), ProjectID: q.Projects[0].ID, WorkspaceID: q.Workspace, SequenceID: 1,
		Assignees: []string{"private＠example.test", "https://example.test/secret", "  Ada   Lin ", strings.Repeat("名", 90)},
	}}
}

func TestDetailPublicNames(t *testing.T) {
	q, p := detailSample(t)
	q.Args = map[string]any{"issue": "WEB-1"}
	a, err := Detail(t.Context(), q, p)
	if err != nil || a.Status != "ok" {
		t.Fatal("missing discussion")
	}
	encoded, err := json.Marshal(a)
	if err != nil || strings.Contains(string(encoded), "example.test") {
		t.Fatal("public labels exposed address or URL")
	}
	names := a.Data["assignees"].([]string)
	comments := a.Data["comments"].([]map[string]any)
	if len(names) != 4 || names[2] != "Ada Lin" || len(names[3]) > 128 || comments[1]["author"] != "Ada Lin" {
		t.Fatal("unbounded or inconsistent labels")
	}
}

func TestDetailSectionFieldCeiling(t *testing.T) {
	for _, tc := range []struct {
		section, missing string
		allowed          bool
	}{
		{"comments", "R.issue:section_cursor", false},
		{"versions", "R.issue:section_cursor", false},
		{"versions", "R.versions:section_cursor", false},
		{"comments", "R.versions:section_cursor", true},
		{"versions", "", true},
	} {
		t.Run(tc.section+"/"+tc.missing, func(t *testing.T) {
			q, p := detailSample(t)
			delete(q.Projects[0].Keys, tc.missing)
			q.Args = map[string]any{"issue": "WEB-1", "include": tc.section}
			a, err := Detail(t.Context(), q, p)
			if err != nil || a.Status != "ok" || !a.Truncated || p.reads != 1 {
				t.Fatal("lost initial page")
			}
			if (a.Next != nil) != tc.allowed || (a.Data["section_cursors"] != nil) != tc.allowed {
				t.Error("incorrect continuation advertised")
			}
			pos := sectionPosition{Project: p.item.ProjectID, Issue: p.item.ID, Section: tc.section, After: "second", Limit: 2}
			// Reproduce an authentic continuation issued by a prior release
			// with exactly the same partial field grant.
			q.Args = map[string]any{"issue": "WEB-1", "section_cursor": q.Cursor("issue-section", pos)}
			b, err := Detail(t.Context(), q, p)
			if err != nil || (b.Status == "ok") != tc.allowed || (p.reads == 2) != tc.allowed {
				t.Fatal("continued outside projected field ceiling")
			}
		})
	}
}
