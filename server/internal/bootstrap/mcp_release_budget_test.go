package bootstrap

import (
	"context"
	"errors"
	"strings"
	"testing"
	"time"

	"github.com/open-nerve/NerveProject/server/internal/modules/identity"
	"github.com/open-nerve/NerveProject/server/internal/modules/mcp"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
)

// Exercise the real resource deadline, including a blocked connection.
// budgetOrigin raises the outer HTTP deadline to a minute. Losing the inner
// cap must fail here, not just in a test that returns DeadlineExceeded itself.
func TestMCPReleaseSlowDependency(t *testing.T) {
	alone(t, timesItself)
	pool := openPool(t, pgtest.NewDatabase(t))
	attempt := 0
	h := budgetOrigin(t, budgetConfig(), mcpBudgetSession, func(ctx context.Context, a identity.DelegatedAccess, q mcp.ToolRequest) (mcp.ToolReply, error) {
		attempt++
		if attempt > 1 {
			return budgetReply(ctx, a, q)
		}
		end, ok := ctx.Deadline()
		if !ok || time.Until(end) < 14*time.Second || time.Until(end) > 15*time.Second {
			t.Fatal("unexpected protocol budget")
		}
		_, err := pool.Exec(ctx, "SELECT pg_sleep(20)")
		if err == nil || !errors.Is(ctx.Err(), context.DeadlineExceeded) {
			t.Fatal("dependency released outside resource deadline")
		}
		return mcp.ToolReply{Text: "do-not-release"}, err
	})
	from := time.Now()
	r := mcpPost(t, h, oldCall, "2025-11-25", "", "")
	elapsed := time.Since(from)
	mcpResult(t, r, 504, -32603)
	if elapsed < 14*time.Second || elapsed > 19*time.Second || strings.Contains(r.Body.String(), "do-not-release") {
		t.Fatal("deadline lost or late data sent", elapsed)
	}
	wait := pgtest.Soon(t)
	for pool.Stat().AcquiredConns() != 0 {
		select {
		case <-wait.Done():
			t.Fatal("slow dependency kept a pool checkout")
		case <-time.After(time.Millisecond * 10):
		}
	}
	if err := pool.Ping(wait); err != nil {
		t.Fatal("unusable pool after timeout")
	}
	mcpResult(t, mcpPost(t, h, oldCall, "2025-11-25", "", ""), 200, 0)
	if attempt != 2 {
		t.Fatal("admission unavailable after timeout")
	}
	t.Logf("real PostgreSQL timeout %.3fs; zero checkouts; fresh request accepted", elapsed.Seconds())
}
