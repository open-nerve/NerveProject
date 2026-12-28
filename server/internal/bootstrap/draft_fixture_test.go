package bootstrap

import (
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
)

func publishPath(id uuid.UUID) string { return draftPath(id) + "/publish" }

// A refused request must preserve all business rows and every non-periodic
// job's insertion identity and payload, including test event probes and unknown
// kinds. Only the complete signature of a declared periodic schedule is noise;
// worker attempt/state/timing updates are not writes by the request.
func publishSnapshot(t *testing.T, w issueWorld) map[string]string {
	t.Helper()
	out := draftState(t, w)
	var projects, queued string
	if err := w.pool.QueryRow(pgtest.Soon(t), "SELECT coalesce(jsonb_agg(to_jsonb(r) ORDER BY id),'[]'::jsonb)::text FROM projects r").Scan(&projects); err != nil {
		t.Fatal(err)
	}
	if err := w.pool.QueryRow(pgtest.Soon(t), `SELECT coalesce(jsonb_agg(to_jsonb(j) ORDER BY id),'[]'::jsonb)::text
 FROM (SELECT id,kind,args,queue,max_attempts,priority,tags,created_at FROM river_job
 WHERE NOT coalesce(kind=ANY($1::text[]) AND queue='periodic' AND args='{}'::jsonb
 AND metadata @> jsonb_build_object('periodic',true,'river:periodic_job_id',kind),false)) j`, periodicKinds()).Scan(&queued); err != nil {
		t.Fatal(err)
	}
	out["projects"], out["river_job"] = projects, queued
	return out
}

const draftsPath = "/api/v0/workspaces/acme/drafts"

type draftHTTP struct {
	ID          uuid.UUID      `json:"id"`
	WorkspaceID uuid.UUID      `json:"workspace_id"`
	ProjectID   *uuid.UUID     `json:"project_id"`
	Payload     map[string]any `json:"payload"`
	CreatedAt   time.Time      `json:"created_at"`
	UpdatedAt   time.Time      `json:"updated_at"`
}

func draftPath(id uuid.UUID) string { return "/api/v0/drafts/" + id.String() }

// Invalid bodies and raw queries deliberately bypass request-contract checking.
func draftRequest(t *testing.T, w issueWorld, who, method, path, body string, want int) string {
	t.Helper()
	req := newRequest(t, method, w.base+path, w.tokens[who], []byte(body))
	res, raw := send(t, req)
	if res.StatusCode != want {
		t.Fatalf("%s %s as %s = %d %s, want %d", method, path, who, res.StatusCode, raw, want)
	}
	w.contract.CheckResponse(t, req, res)
	return string(raw)
}

func createDraftHTTP(t *testing.T, w issueWorld, who, body string) draftHTTP {
	t.Helper()
	raw := draftRequest(t, w, who, "POST", draftsPath, body, 201)
	listKeys(t, []byte(raw), "id", "workspace_id", "project_id", "payload", "created_at", "updated_at")
	var d draftHTTP
	decodeAnswer(t, raw, &d)
	return d
}

// draftIn is alice's draft in Web with payload, as saved.
func (w issueWorld) draftIn(t *testing.T, payload string) draftHTTP {
	t.Helper()
	return createDraftHTTP(t, w, "alice", `{"project_id":"`+w.web.String()+`","payload":`+payload+`}`)
}
