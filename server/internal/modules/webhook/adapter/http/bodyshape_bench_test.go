package httpadapter_test

import (
	"testing"

	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/adapter/http/gen"
)

// BenchmarkCheckWebhookBody measures the structure check of createWebhook's body (M2 handoff §2, M8 P7c spec §2.11
// ④) against the table the module's middleware checks with (gen.BodyShapes()). In the module's own test package: a
// platform package never imports a module (re-123 m5). go test -run '^$' -bench CheckWebhookBody -benchmem
// ./internal/modules/webhook/adapter/http/
func BenchmarkCheckWebhookBody(b *testing.B) {
	const pattern = "POST /api/v0/workspaces/{slug}/webhooks"
	body := []byte(`{"url":"https://hooks.example.com/nerve","project":true,"issue":true,"issue_comment":true,` +
		`"cycle":false,"module":false,"is_active":true}`)
	table := gen.BodyShapes()
	if _, ok := table.Roots[pattern]; !ok {
		b.Fatalf("gen.BodyShapes() has no root for %s", pattern)
	}
	b.ReportAllocs()
	b.SetBytes(int64(len(body)))
	for b.Loop() {
		if err := table.Check(pattern, body); err != nil {
			b.Fatalf("Check(%s) = %v, want nil", pattern, err)
		}
	}
}
