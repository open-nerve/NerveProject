package bootstrap

import (
	"strings"
	"testing"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/mcp"
)

func TestMCPReplyOverBudgetKeepsWriteEvidence(t *testing.T) {
	t.Parallel()
	live := (mcp.Contracts{}).Released()
	q := mcp.Query{Catalog: live.Project(live.Choices(), false)}
	ref := uuid.NewV7()
	for _, tc := range []struct {
		tool, right, status       string
		written, replayed, lookup bool
	}{
		{"find_issues", "R.list", "failed", false, false, false},
		{"update_issue", "W.update", "unknown", true, false, true},
		{"get_operation", "C.receipt", "unknown", false, true, false},
	} {
		q.Tool = tc.tool
		var b mcp.Branch
		for _, tool := range q.Catalog {
			for _, branch := range tool.Branches {
				if branch.Right == tc.right {
					b = branch
				}
			}
		}
		if b.Right == "" {
			t.Fatal("missing fixture", tc.right)
		}
		raw := mcp.Answer{Status: "ok", Summary: strings.Repeat("private", 3000), Written: tc.written, References: []uuid.UUID{ref},
			Data: map[string]any{"operation_ref": "op_original", "replayed": tc.replayed}}
		reply, err := renderMCPAnswer(q, b, raw)
		r := reply.Structured
		if err != nil || !reply.IsError || reply.Code != "result_too_large" || r["status"] != tc.status || r["written"] != tc.written || r["truncated"] != true ||
			strings.Contains(reply.Text, "private") || len(reply.Text) > b.ResponseLimit() {
			t.Errorf("%s lost the safety boundary", tc.tool)
		}
		if len(reply.References) != 1 || reply.References[0] != ref || reply.Replayed != tc.replayed {
			t.Errorf("%s lost audit facts", tc.tool)
		}
		next, _ := r["next"].(map[string]any)
		if (next["tool"] == "get_operation") != tc.lookup {
			t.Errorf("%s must not loop on the same oversized result", tc.tool)
		}
		if (tc.status == "unknown") != strings.Contains(reply.Text, "op_original") {
			t.Errorf("%s wrong recovery reference", tc.tool)
		}
	}
}
