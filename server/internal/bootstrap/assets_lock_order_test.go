package bootstrap

import (
	"fmt"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/open-nerve/NerveProject/server/internal/platform/config"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
)

func TestAssetCopyProjectLockOrder(t *testing.T) {
	t.Parallel()
	for _, order := range []string{"ascending", "descending", "same"} {
		t.Run(order, func(t *testing.T) {
			url := pgtest.NewDatabase(t)
			w := newIssueWorldOnRequests(t, url, openPool(t, url), func(c *config.Config) {
				c.Issue.WriteGate = config.WriteGateConfig{PerProject: 1, MaxQueue: 0, MaxWait: time.Second}
			}, &requestQueries{})
			low := w.web
			high := createdProject(t, w.contract, w.base, w.tokens["alice"], "acme", "Other", "OTHER")
			if low.Compare(high) >= 0 {
				t.Fatal("fixture did not produce distinct ordered project IDs")
			}
			sourceProject, targetProject := low, high
			if order == "descending" {
				sourceProject, targetProject = high, low
			}
			if order == "same" {
				targetProject = low
			}
			sourceIssue := w.newWorkItemIn(t, sourceProject, `{"name":"Source"}`)
			targetIssue := w.newWorkItemIn(t, targetProject, `{"name":"Target"}`)
			file := uploadedAssetHTTP(t, w, "alice", "ISSUE_ATTACHMENT", assetScopeBody("issue", sourceIssue), "source.txt", "text/plain", []byte("copy"))
			lower := holding(t, w.pool, "SELECT id FROM projects WHERE id=$1 FOR SHARE", low)
			defer requestRelease(t, lower)
			var upper pgx.Tx
			if order != "same" {
				upper = holding(t, w.pool, "SELECT id FROM projects WHERE id=$1 FOR SHARE", high)
				defer requestRelease(t, upper)
			}
			asset := holding(t, w.pool, "SELECT id FROM file_assets WHERE id=$1 FOR SHARE", file.Asset.ID)
			defer requestRelease(t, asset)
			body := fmt.Sprintf(`{"purpose":"ISSUE_ATTACHMENT","scope":%s}`, assetScopeBody("issue", targetIssue))
			req := newRequest(t, "POST", w.base+duplicateAssetPath(file.Asset.ID), w.tokens["alice"], []byte(body))
			probe := w.observe(req)
			result := sendInBackground(req)
			requestBlocked(t, w.pool, probe, lower.Conn().PgConn().PID(), "projects")
			requestRelease(t, lower)
			if upper != nil {
				requestBlocked(t, w.pool, probe, upper.Conn().PgConn().PID(), "projects")
				if got := requestRowLock(t, w.pool, w.pool, probe, "projects WHERE id=$1", low); got != "FOR NO KEY UPDATE" {
					t.Fatalf("low project before high=%s", got)
				}
				requestRelease(t, upper)
			}
			pid := requestBlocked(t, w.pool, probe, asset.Conn().PgConn().PID(), "file_assets")
			if got := requestWrittenTables(t, w.pool, pid); len(got) != 0 {
				t.Fatalf("copy wrote target before locking source: %v", got)
			}
			for _, id := range []uuid.UUID{sourceProject, targetProject} {
				if got := requestRowLock(t, w.pool, w.pool, probe, "projects WHERE id=$1", id); got != "FOR NO KEY UPDATE" {
					t.Fatalf("project %s=%s before source lock", id, got)
				}
			}
			requestRelease(t, asset)
			got := receiveWithin(t, result, 5*time.Second, "copy with sorted project locks")
			if got.err != nil || got.res.StatusCode != 201 {
				t.Fatalf("copy=%+v", got)
			}
			w.contract.CheckResponse(t, req, got.res)
		})
	}
}
