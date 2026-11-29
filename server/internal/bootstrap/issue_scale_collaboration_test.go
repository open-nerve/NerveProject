package bootstrap

import (
	"context"
	"encoding/json"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"

	issueriver "github.com/open-nerve/NerveProject/server/internal/modules/issue/adapter/river"
	navigationriver "github.com/open-nerve/NerveProject/server/internal/modules/navigation/adapter/river"
	notificationriver "github.com/open-nerve/NerveProject/server/internal/modules/notification/adapter/river"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
)

// scaleCollaborationTable is one kind of M7's rows in the deletion scale
// (M7/P8 spec 2.5): its table, a parent's rows (Where, the parent $1), the
// job that deletes them and their number, Fixed and Each of the parent's
// first Cap work items. A project's notifications go by
// notification.delete_rows once its work items are deleted; its views,
// favorites and recent visits by navigation.delete_rows, a step each
// (navigation/app/delete_rows.go); its intake rows by issue.delete_rows
// (DeletionRowSteps). A workspace's own views, folders and favorites
// without a project go by its own navigation.delete_rows, a step each. Each
// step of a deleted parent's job takes two or more of the test app's
// batches of 1000 (testConfig); the neighbour's one work item is the probe.
type scaleCollaborationTable struct {
	Table, Where, Job string
	Fixed, Each, Cap  int
}

func (r scaleCollaborationTable) want(items int) int { return r.Fixed + r.Each*min(items, r.Cap) }

var (
	scaleCollaborationProjectRows = []scaleCollaborationTable{
		{"notifications", "project_id=$1", notificationriver.DeleteRowsKind, 0, 3, 500},
		{"issue_views", "project_id=$1", navigationriver.DeleteRowsKind, 1200, 0, 0},
		{"user_favorites", "project_id=$1", navigationriver.DeleteRowsKind, 3 * (1 + 7 + 5 + 400), 0, 0},
		{"user_recent_visits", "project_id=$1", navigationriver.DeleteRowsKind, 3, 3, 400},
		{"intake_issues", "project_id=$1", issueriver.DeleteRowsKind, 0, 1, 1200},
	}
	scaleCollaborationWorkspaceRows = []scaleCollaborationTable{
		{"issue_views", "workspace_id=$1 AND project_id IS NULL", navigationriver.DeleteRowsKind, 1200, 0, 0},
		{"user_favorites", "workspace_id=$1 AND project_id IS NULL AND entity_type='folder'", navigationriver.DeleteRowsKind, 3 * 350, 0, 0},
		{"user_favorites", "workspace_id=$1 AND project_id IS NULL AND entity_type<>'folder'", navigationriver.DeleteRowsKind, 3 * 400, 0, 0},
	}
)

// seedCollaborationAtScale writes M7's rows of the projects and of the
// workspaces' own in one transaction, each table interleaving its parents
// as seedPlanningAtScale's do, then analyzes them. Alice, bob and walt each
// favorite a project, its unarchived cycles and modules (in his folder of
// the project) and 400 of its 1200 views, and visited it and its first 400
// work items; in a workspace he has 350 folders and favorites 400 of its
// 1200 views, the first 350 each in a folder. A project's first 500 work
// items notify each of them (another the actor), its first 1200 are in
// its intake in the five statuses in turn, work item 1 (the probe) accepted
// so that its writes go on. It bypasses the product's rules (20 visits).
func (w issueWorld) seedCollaborationAtScale(t *testing.T, projects, workspaces []uuid.UUID) (time.Duration, time.Duration) {
	t.Helper()
	ctx, cancel := context.WithTimeout(t.Context(), 5*time.Minute)
	defer cancel()
	start := time.Now()
	tx, err := w.pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = tx.Rollback(context.Background()) }()
	alice, bob, walt := w.ids["alice"], w.ids["bob"], w.ids["walt"]
	for _, s := range []struct {
		sql  string
		args []any
	}{
		{`WITH s AS MATERIALIZED (SELECT workspace_id,id project_id,'View '||k name,k FROM projects,generate_series(0,1199) k WHERE id=ANY($1)
     UNION ALL SELECT id,NULL,'Workspace view '||k,k FROM workspaces,generate_series(0,1199) k WHERE id=ANY($2) ORDER BY k,workspace_id,project_id)
   INSERT INTO issue_views(id,workspace_id,project_id,name,filters,display_filters,display_properties,owned_by_id,created_by_id,updated_by_id,created_at,updated_at)
   SELECT uuidv7(),workspace_id,project_id,name,'{"priority":["urgent"]}',$6::jsonb,$7::jsonb,o,o,o,now(),now() FROM s,LATERAL (VALUES ((ARRAY[$3::uuid,$4::uuid,$5::uuid])[k%3+1])) a(o)`,
			[]any{projects, workspaces, alice, bob, walt, defaultDisplay, defaultProperties}},
		{`WITH s AS MATERIALIZED (SELECT w.id workspace_id,u,k FROM workspaces w,unnest(ARRAY[$2::uuid,$3::uuid,$4::uuid]) u,generate_series(0,349) k WHERE w.id=ANY($1) ORDER BY k,u,w.id)
   INSERT INTO user_favorites(id,workspace_id,project_id,user_id,entity_type,entity_identifier,name,parent_id,sequence,created_by_id,updated_by_id,created_at,updated_at)
   SELECT uuidv7(),workspace_id,NULL,u,'folder',NULL,'Shelf '||k,NULL,65535*(k+1),u,u,now(),now() FROM s`, []any{workspaces, alice, bob, walt}},
		{`WITH q AS (SELECT id project_id,workspace_id,row_number() OVER(PARTITION BY workspace_id ORDER BY id)-1 shelf FROM projects WHERE id=ANY($1)),
   t AS (SELECT q.*,'project' kind,q.project_id target,0 k FROM q
     UNION ALL SELECT q.*,'cycle',c.id,row_number() OVER(PARTITION BY c.project_id ORDER BY c.id) FROM q JOIN cycles c USING(project_id) WHERE c.archived_at IS NULL
     UNION ALL SELECT q.*,'module',m.id,7+row_number() OVER(PARTITION BY m.project_id ORDER BY m.id) FROM q JOIN modules m USING(project_id) WHERE m.archived_at IS NULL
     UNION ALL SELECT q.*,'view',v.id,12+v.n FROM q JOIN (SELECT project_id,id,row_number() OVER(PARTITION BY project_id ORDER BY id) n FROM issue_views WHERE project_id=ANY($1)) v USING(project_id) WHERE v.n<=400),
   s AS MATERIALIZED (SELECT t.*,u,f.id folder FROM t CROSS JOIN unnest(ARRAY[$2::uuid,$3::uuid,$4::uuid]) u
     JOIN user_favorites f ON f.user_id=u AND f.workspace_id=t.workspace_id AND f.entity_type='folder' AND f.name='Shelf '||t.shelf ORDER BY t.k,u,t.project_id)
   INSERT INTO user_favorites(id,workspace_id,project_id,user_id,entity_type,entity_identifier,parent_id,sequence,created_by_id,updated_by_id,created_at,updated_at)
   SELECT uuidv7(),workspace_id,project_id,u,kind,target,CASE WHEN kind IN ('cycle','module') THEN folder END,65535*(k+1),u,u,now(),now() FROM s`, []any{projects, alice, bob, walt}},
		{`WITH v AS (SELECT workspace_id,id,row_number() OVER(PARTITION BY workspace_id ORDER BY id) n FROM issue_views WHERE workspace_id=ANY($1) AND project_id IS NULL),
   s AS MATERIALIZED (SELECT v.*,u,f.id folder FROM v CROSS JOIN unnest(ARRAY[$2::uuid,$3::uuid,$4::uuid]) u
     LEFT JOIN user_favorites f ON f.user_id=u AND f.workspace_id=v.workspace_id AND f.entity_type='folder' AND f.name='Shelf '||(v.n-1) WHERE v.n<=400 ORDER BY v.n,u,v.workspace_id)
   INSERT INTO user_favorites(id,workspace_id,project_id,user_id,entity_type,entity_identifier,parent_id,sequence,created_by_id,updated_by_id,created_at,updated_at)
   SELECT uuidv7(),workspace_id,NULL,u,'view',id,folder,65535*n,u,u,now(),now() FROM s`, []any{workspaces, alice, bob, walt}},
		{`WITH t AS (SELECT workspace_id,id project_id,'project' kind,id target,0 k FROM projects WHERE id=ANY($1)
     UNION ALL SELECT workspace_id,project_id,'issue',id,sequence_id FROM issues WHERE project_id=ANY($1) AND sequence_id<=400),
   s AS MATERIALIZED (SELECT t.*,u FROM t,unnest(ARRAY[$2::uuid,$3::uuid,$4::uuid]) u ORDER BY k,u,project_id)
   INSERT INTO user_recent_visits(id,workspace_id,project_id,user_id,entity_type,entity_identifier,visited_at,created_by_id,updated_by_id,created_at,updated_at)
   SELECT uuidv7(),workspace_id,project_id,u,kind,target,now()-k*interval '1 minute',u,u,now(),now() FROM s`, []any{projects, alice, bob, walt}},
		{`WITH s AS MATERIALIZED (SELECT i.workspace_id,i.project_id,i.id,(ARRAY['accepted','pending','snoozed','declined','duplicate'])[((i.sequence_id-1)%5+1)::int] status,d.id duplicate
     FROM issues i LEFT JOIN issues d ON d.project_id=i.project_id AND d.sequence_id=i.sequence_id+10000 WHERE i.project_id=ANY($1) AND i.sequence_id<=1200 ORDER BY i.sequence_id,i.project_id)
   INSERT INTO intake_issues(id,workspace_id,project_id,issue_id,status,snoozed_till,duplicate_to_id,created_by_id,updated_by_id)
   SELECT uuidv7(),workspace_id,project_id,id,status,CASE WHEN status='snoozed' THEN now()+interval '7 days' END,CASE WHEN status='duplicate' THEN duplicate END,$2,$2 FROM s`, []any{projects, alice}},
		{`WITH s AS MATERIALIZED (SELECT i.workspace_id,i.project_id,i.id,i.name,i.sequence_id,i.created_by_id,r.u,r.n,(ARRAY[$2::uuid,$3::uuid,$4::uuid])[(r.n%3+1)::int] actor
     FROM issues i,unnest(ARRAY[$2::uuid,$3::uuid,$4::uuid]) WITH ORDINALITY r(u,n) WHERE i.project_id=ANY($1) AND i.sequence_id<=500 ORDER BY i.sequence_id,r.n,i.project_id)
   INSERT INTO notifications(id,workspace_id,project_id,receiver_id,triggered_by_id,issue_id,issue_created_by_id,sender,data,event_id,change_seq,created_at,updated_at)
   SELECT uuidv7(),workspace_id,project_id,u,actor,id,created_by_id,(ARRAY['created','assigned','subscribed','mentioned'])[((sequence_id+n)%4+1)::int],
     jsonb_build_object('issue',jsonb_build_object('id',id,'name',name,'sequence_id',sequence_id),'change',jsonb_build_object('field','name','verb','updated','new_value',name)),
     md5(id::text)::uuid,0,now(),now() FROM s`, []any{projects, alice, bob, walt}},
	} {
		if _, err = tx.Exec(ctx, s.sql, s.args...); err != nil {
			t.Fatal(err)
		}
	}
	if err = tx.Commit(ctx); err != nil {
		t.Fatal(err)
	}
	seeded := time.Since(start)
	start = time.Now()
	if _, err = w.pool.Exec(ctx, `ANALYZE notifications,issue_views,user_favorites,user_recent_visits,intake_issues`); err != nil {
		t.Fatal(err)
	}
	return seeded, time.Since(start)
}

type scaleCollaborationCount struct {
	Parent                                     uuid.UUID
	Table, Where, Job                          string
	Items, Want, Total, Live, Stamped, Batches int
}

// checkScaleCollaborationRows checks M7's rows of each project and each
// workspace's own against the parent, independently of the seeding SQL. A
// parent in gone is deleted, and so is each of its rows, none removed (soft
// deletion), each stamped with the parent's deletion moment and deleter, in
// two or more batches (the transactions that wrote them). Any other
// parent's rows are live: a deletion leaves its neighbours as they were.
func (w issueWorld) checkScaleCollaborationRows(t *testing.T, projects, workspaces []uuid.UUID, gone map[uuid.UUID]bool, dir, name string) {
	t.Helper()
	ctx, cancel := context.WithTimeout(t.Context(), 3*time.Minute)
	defer cancel()
	var evidence []scaleCollaborationCount
	for _, parents := range []struct {
		table string
		ids   []uuid.UUID
		rows  []scaleCollaborationTable
	}{{"projects", projects, scaleCollaborationProjectRows}, {"workspaces", workspaces, scaleCollaborationWorkspaceRows}} {
		for _, id := range parents.ids {
			items, at, by := 0, (*time.Time)(nil), (*uuid.UUID)(nil)
			if err := w.pool.QueryRow(ctx, "SELECT (SELECT count(*) FROM issues WHERE project_id=$1),deleted_at,updated_by_id FROM "+parents.table+" WHERE id=$1", id).Scan(&items, &at, &by); err != nil {
				t.Fatal(err)
			}
			deleted := gone[id]
			for _, table := range parents.rows {
				r := scaleCollaborationCount{Parent: id, Table: table.Table, Where: table.Where, Job: table.Job, Items: items, Want: table.want(items)}
				if err := w.pool.QueryRow(ctx, "SELECT count(*),count(*) FILTER(WHERE deleted_at IS NULL),count(*) FILTER(WHERE deleted_at=$2 AND updated_at=$2 AND updated_by_id=$3),count(DISTINCT xmin::text) FILTER(WHERE deleted_at IS NOT NULL) FROM "+pgx.Identifier{table.Table}.Sanitize()+" WHERE "+table.Where, id, at, by).Scan(&r.Total, &r.Live, &r.Stamped, &r.Batches); err != nil {
					t.Fatal(err)
				}
				evidence = append(evidence, r)
				listEvidence(t, dir, name+"-counts", evidence)
				switch {
				case r.Total != r.Want:
					t.Fatalf("SP2 M7 %s (%s) parent=%s total=%d want %d", r.Table, r.Where, id, r.Total, r.Want)
				case deleted && r.Live != 0:
					t.Fatalf("SP2 M7 %s (%s) parent=%s live=%d want 0, deleted by %s", r.Table, r.Where, id, r.Live, r.Job)
				case deleted && (r.Stamped != r.Total || r.Batches < 2):
					t.Fatalf("SP2 M7 %s (%s) parent=%s stamped=%d of %d in %d batches; want each by %s in at least two", r.Table, r.Where, id, r.Stamped, r.Total, r.Batches, r.Job)
				case !deleted && r.Live != r.Total:
					t.Fatalf("SP2 M7 neighbour %s (%s) parent=%s live=%d want %d", r.Table, r.Where, id, r.Live, r.Total)
				}
			}
		}
	}
}

type scaleCollaborationJob struct {
	ID                                     int64
	Kind, Scope                            string
	Parent                                 uuid.UUID
	State                                  string
	Attempt, Failures, Snoozes, Runs       int
	RunningSeconds, FirstRunToFinalSeconds float64
	Transitions                            []jobTransition
}

// scaleCollaborationJobs finds, as the deletion answers and without a wait,
// each deleted project's notification.delete_rows and navigation.delete_rows
// and, for a workspace's deletion, the workspace's own navigation.delete_rows:
// the deletion's transaction enqueued them (notification/app/
// deletion_events.go, navigation/app/delete_rows_on_deletion.go).
func (w issueWorld) scaleCollaborationJobs(t *testing.T, projects []scaleProject, workspace bool) []scaleCollaborationJob {
	t.Helper()
	jobs := make([]scaleCollaborationJob, 0, 2*len(projects)+1)
	for _, p := range projects {
		jobs = append(jobs, w.scaleCollaborationJob(t, notificationriver.DeleteRowsKind, "project", p.ID), w.scaleCollaborationJob(t, navigationriver.DeleteRowsKind, "project", p.ID))
	}
	if workspace {
		jobs = append(jobs, w.scaleCollaborationJob(t, navigationriver.DeleteRowsKind, "workspace", projects[0].Workspace))
	}
	return jobs
}

// scaleCollaborationJob reads the deleted parent's one job of kind: its
// deletion's moment and deleter, the default queue, River's 25 attempts.
func (w issueWorld) scaleCollaborationJob(t *testing.T, kind, scope string, parent uuid.UUID) scaleCollaborationJob {
	t.Helper()
	at, by := time.Time{}, uuid.UUID{}
	if err := w.pool.QueryRow(pgtest.Soon(t), "SELECT deleted_at,updated_by_id FROM "+scope+"s WHERE id=$1", parent).Scan(&at, &by); err != nil {
		t.Fatal(err)
	}
	rows, err := w.pool.Query(pgtest.Soon(t), `SELECT id,args,queue,max_attempts FROM river_job WHERE kind=$1 AND coalesce(args->>'id',args->>'project_id')=$2 AND coalesce(args->>'scope','project')=$3`, kind, parent.String(), scope)
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	var found []scaleCollaborationJob
	for rows.Next() {
		job, raw, queue, attempts := scaleCollaborationJob{Kind: kind, Scope: scope, Parent: parent}, []byte(nil), "", 0
		if err := rows.Scan(&job.ID, &raw, &queue, &attempts); err != nil {
			t.Fatal(err)
		}
		fields, navigation, notification := map[string]any{}, navigationriver.DeleteRowsArgs{}, notificationriver.DeleteRowsArgs{}
		if json.Unmarshal(raw, &fields) != nil || json.Unmarshal(raw, &navigation) != nil || json.Unmarshal(raw, &notification) != nil {
			t.Fatalf("SP2 M7 %s args %s", kind, raw)
		}
		ok := string(navigation.Scope) == scope && navigation.ID == parent && navigation.At.Equal(at) && navigation.By == by && len(fields) == 4
		if kind == notificationriver.DeleteRowsKind {
			ok = notification.ProjectID == parent && notification.At.Equal(at) && notification.By == by && len(fields) == 3
		}
		if !ok || queue != "default" || attempts != 25 {
			t.Fatalf("SP2 M7 %s job lost the deletion's context: %s %s/%d; want %s %s at %s by %s", kind, raw, queue, attempts, scope, parent, at, by)
		}
		found = append(found, job)
	}
	if err := rows.Err(); err != nil {
		t.Fatal(err)
	}
	if len(found) != 1 {
		t.Fatalf("SP2 M7 %s %s %s jobs=%d as the deletion answers; want exactly one", kind, scope, parent, len(found))
	}
	return found[0]
}

// scaleCollaborationWait bounds M7's jobs of a step after its issue and
// planning jobs have completed (M7/P8 spec 2.5).
const scaleCollaborationWait = 120 * time.Second

// awaitScaleCollaborationDeletions waits for M7's jobs of a step to
// complete in their first attempt, none failed, cancelled or discarded. A
// snooze is recorded, not refused, as in awaitScalePlanningDeletions:
// notification.delete_rows snoozes every 500 ms while its project's work
// items are being deleted (M7 P1b spec 2.8), either job at its budget.
// Then each job's runs, snoozes and running seconds; batches are the rows'.
func (w issueWorld) awaitScaleCollaborationDeletions(t *testing.T, jobs []scaleCollaborationJob, dir, name string) {
	t.Helper()
	ids := make([]int64, 0, len(jobs))
	for _, j := range jobs {
		ids = append(ids, j.ID)
	}
	start := time.Now()
	requestEventuallyWithin(t, "SP2 M7 deletion jobs completed", scaleCollaborationWait, func(ctx context.Context) bool {
		var done, failed int
		if err := w.pool.QueryRow(ctx, `SELECT count(*) FILTER(WHERE state='completed'),count(*) FILTER(WHERE state IN ('cancelled','discarded') OR coalesce(cardinality(errors),0)>0) FROM river_job WHERE id=ANY($1)`, ids).Scan(&done, &failed); err != nil && ctx.Err() == nil {
			t.Fatal(err)
		}
		if failed != 0 {
			t.Fatalf("SP2 M7 deletion jobs %v: %d failed, cancelled or discarded", ids, failed)
		}
		return done == len(ids)
	})
	listEvidence(t, dir, name+"-collaboration-wait", map[string]any{"window_seconds": scaleCollaborationWait.Seconds(), "waited_seconds": time.Since(start).Seconds()})
	for i := range jobs {
		j := &jobs[i]
		if err := w.pool.QueryRow(pgtest.Soon(t), "SELECT state::text,attempt,coalesce(cardinality(errors),0),coalesce((metadata->>'snoozes')::int,0) FROM river_job WHERE id=$1", j.ID).Scan(&j.State, &j.Attempt, &j.Failures, &j.Snoozes); err != nil {
			t.Fatal(err)
		}
		j.Transitions = jobTransitions(t, w.pool, j.ID)
		var first, running time.Time
		for _, tr := range j.Transitions {
			if tr.To == "running" {
				j.Runs++
				running = tr.At
				if first.IsZero() {
					first = tr.At
				}
			} else if tr.From == "running" {
				j.RunningSeconds += tr.At.Sub(running).Seconds()
			}
		}
		if j.Runs == 0 || j.State != "completed" || j.Attempt != 1 || j.Failures != 0 || j.Transitions[len(j.Transitions)-1].To != "completed" {
			t.Fatalf("SP2 M7 job=%d %+v; want its runs observed up to its completion in its first attempt", j.ID, j)
		}
		j.FirstRunToFinalSeconds = j.Transitions[len(j.Transitions)-1].At.Sub(first).Seconds()
		listEvidence(t, dir, name+"-collaboration-jobs", jobs)
		t.Logf("SP2 M7 job=%d kind=%s scope=%s parent=%s runs=%d snoozes=%d attempt=%d running_seconds=%.6f first_run_to_final_seconds=%.6f", j.ID, j.Kind, j.Scope, j.Parent, j.Runs, j.Snoozes, j.Attempt, j.RunningSeconds, j.FirstRunToFinalSeconds)
	}
}
