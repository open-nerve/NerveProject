package httpadapter_test

import (
	"encoding/json"
	"reflect"
	"strings"
	"testing"

	httpadapter "github.com/open-nerve/NerveProject/server/internal/modules/issue/adapter/http"
	"github.com/open-nerve/NerveProject/server/internal/modules/issue/domain"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver/apitest"
)

// draftV1 is a draft's payload as the first version stores it, each of its
// eleven fields given. Databases hold such rows: a test that fails on it is
// not mended by changing it, but by a migration that rewrites the drafts (v0
// design 5.4), whose test this then feeds. A field added since goes into a
// sample of its own.
const draftV1 = `{"name":"Fix the login","description_html":"<p>Steps</p>","state_id":"0199a2b4-0000-7000-8000-0000000000c1","priority":"urgent",` +
	`"assignee_ids":["0199a2b4-0000-7000-8000-0000000000c2"],"label_ids":["0199a2b4-0000-7000-8000-0000000000c3","0199a2b4-0000-7000-8000-0000000000c4"],` +
	`"start_date":"2026-11-01","target_date":"2026-11-30","parent_id":"0199a2b4-0000-7000-8000-0000000000c5",` +
	`"cycle_id":"0199a2b4-0000-7000-8000-0000000000c6","module_ids":["0199a2b4-0000-7000-8000-0000000000c7"]}`

// A draft of the first version is answered whole and published: no field of
// it is left out, refused, or given a value this nerve no longer takes. What
// an answer leaves out is gone at the draft's next save, for the web app
// sends the whole payload back, so a change of IssueCreate that these drafts
// do not fit is stopped here, before a migration is forgotten.
func TestTheFirstVersionsDraftsAreAnsweredAndPublished(t *testing.T) {
	for _, priority := range []string{"urgent", "high", "medium", "low", "none"} {
		stored := strings.Replace(draftV1, `"urgent"`, `"`+priority+`"`, 1)
		var want any
		if err := json.Unmarshal([]byte(stored), &want); err != nil {
			t.Fatal(err)
		}
		h := newServer(t, httpadapter.UseCases{GetDraft: draftGet{domain.Draft{ID: webSixID, WorkspaceID: acmeID, CreatedByID: aliceID, Payload: json.RawMessage(stored), CreatedAt: created, UpdatedAt: created}}})
		res, body := apitest.Do(t, h, apitest.Request("GET", "/api/v0/drafts/"+webSixID.String(), "alice", ""))
		var got struct{ Payload any }
		if err := json.Unmarshal([]byte(body), &got); err != nil || res.StatusCode != 200 || !reflect.DeepEqual(got.Payload, want) {
			t.Errorf("answered %d %s\nwant the payload stored, %s", res.StatusCode, body, stored)
		}
		in, err := httpadapter.IssueCreatePayloadDecoder{}.DecodeCreatePayload([]byte(stored))
		if err != nil {
			t.Errorf("publishing refuses its structure: %v", err)
			continue
		}
		if _, err := domain.CheckNewIssue(in); err != nil {
			t.Errorf("publishing refuses its values, of priority %s: %v", priority, err)
		}
	}
}
