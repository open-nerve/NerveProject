package bootstrap

import (
	"context"
	"encoding/json"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/open-nerve/NerveProject/server/internal/platform/config"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
)

func readObservedJob(t testing.TB, pool *pgxpool.Pool, job deletionJob) observedJob {
	t.Helper()
	var out observedJob
	var raw []byte
	var kind, queue string
	var maximum int
	err := pool.QueryRow(pgtest.Soon(t), `SELECT state::text,attempt,coalesce(cardinality(errors),0),coalesce((metadata->>'snoozes')::int,0),finalized_at,to_json(errors),kind,args,queue,max_attempts FROM river_job WHERE id=$1`, job.ID).Scan(&out.State, &out.Attempt, &out.Failures, &out.Snoozes, &out.Finalized, &out.Errors, &kind, &raw, &queue, &maximum)
	if err != nil {
		t.Fatal(err)
	}
	got := deletionJob{ID: job.ID}
	if err := json.Unmarshal(raw, &got); err != nil {
		t.Fatal(err)
	}
	if got != job || kind != "issue.delete_rows" || queue != "default" || maximum != 25 {
		t.Fatalf("job identity/options changed: %+v %s %s %d", got, kind, queue, maximum)
	}
	return out
}

func awaitObservedJob(t *testing.T, pool *pgxpool.Pool, job deletionJob, ready func(observedJob) bool) observedJob {
	t.Helper()
	var got observedJob
	requestEventuallyWithin(t, "River lifecycle", 20*time.Second, func(context.Context) bool {
		got = readObservedJob(t, pool, job)
		return ready(got)
	})
	t.Logf("job=%d state=%s attempt=%d errors=%s snoozes=%d transitions=%+v", job.ID, got.State, got.Attempt, got.Errors, got.Snoozes, jobTransitions(t, pool, job.ID))
	return got
}

func TestJobStateObserverRunsWithRuntimeRole(t *testing.T) {
	alone(t, changesRoles)
	roles := newSplitRoles(t)
	observeJobStates(t, roles.owner)
	w := newIssueWorldOn(t, roles.serverURL, roles.owner, func(*config.Config) {})
	createDraftHTTP(t, w, "alice", `{"project_id":"`+w.web.String()+`","payload":{}}`)
	holder := holdProjectDeletion(t, roles.owner, w.web)
	w.send(t, "alice", "DELETE", "/api/v0/projects/"+w.web.String(), "", 204)
	job := projectDeletionJob(t, roles.owner, w.web)
	deletionWorkerBlocked(t, roles.server, holder, job, "draft_issues")
	requestRelease(t, holder)
	waitDeletionJob(t, roles.owner, job, "completed")
	assertJobRuns(t, roles.server, job, []int{1}, "completed")
}
