package httpadapter_test

import (
	"strings"
	"testing"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue/adapter/http/gen"
)

// BenchmarkCheckIssueBodies measures the structure check of the module's most common request bodies (M2 handoff §2:
// a body is read three times, the ambiguity scan and the table's walk of bodyshape.Table.Check, then the generated
// decoder; M8 P7c spec §2.11 ④), each against the table the module's middleware checks with (gen.BodyShapes()): a
// work item with a 4 KiB description, an update of three fields and a 2 KiB comment. In the module's own test package:
// a platform package never imports a module (re-123 m5). go test -run '^$' -bench CheckIssueBodies -benchmem
// ./internal/modules/issue/adapter/http/
func BenchmarkCheckIssueBodies(b *testing.B) {
	const id = `"0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b"`
	bodies := []struct{ name, pattern, body string }{
		{"createIssue", "POST /api/v0/projects/{project_id}/issues", `{"name":"Check the release notes","description_html":"<p>` +
			strings.Repeat("x", 4096) + `</p>","priority":"high","state_id":` + id + `,"label_ids":[` + id + `],"assignee_ids":[` + id + `]}`},
		{"updateIssue", "PATCH /api/v0/issues/{issue_id}", `{"name":"Check the release notes again","priority":"low","state_id":` + id + `}`},
		{"createIssueComment", "POST /api/v0/issues/{issue_id}/comments", `{"comment_html":"<p>` + strings.Repeat("x", 2048) + `</p>"}`},
	}
	table := gen.BodyShapes()
	for _, c := range bodies {
		body := []byte(c.body)
		if _, ok := table.Roots[c.pattern]; !ok {
			b.Fatalf("gen.BodyShapes() has no root for %s", c.pattern)
		}
		b.Run(c.name, func(b *testing.B) {
			b.ReportAllocs()
			b.SetBytes(int64(len(body)))
			for b.Loop() {
				if err := table.Check(c.pattern, body); err != nil {
					b.Fatalf("Check(%s) = %v, want nil", c.pattern, err)
				}
			}
		})
	}
}
