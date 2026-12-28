package bootstrap

import (
	"slices"
	"strings"
	"testing"
	"uuid"
)

func (f deletionWindowFixture) requests(t *testing.T, workspace bool) []deletionWindowRequest {
	t.Helper()
	absent := f.x.absent(workspace)
	var requests []deletionWindowRequest
	for _, row := range deletionWindowCases() {
		path, body := row.request(f.x)
		if !pathOf(row.pattern, strings.Split(path, "?")[0]) {
			t.Fatal("wrong operation target", row.op, path)
		}
		r := deletionWindowRequest{name: row.op, actor: "alice", method: row.method, path: path, body: body, want: 404}
		if !workspace {
			switch row.op {
			case "searchIssues", "listMemberIssues", "listWorkspaceIssues", "listDrafts", "getIntakeCounts":
				r.want = 200
			case "createDraft":
				r.want = 422
			}
		}
		if r.want != 200 {
			r.absentPath, r.absentBody = row.request(absent)
		}
		if row.op == "createDraft" && !workspace {
			r.check = windowField("project_id not_allowed")
		}
		if !workspace {
			switch row.op {
			case "searchIssues":
				r.check = windowIDs(f.kept[2], f.kept[1], f.kept[0])
			case "listMemberIssues":
				r.check = windowPageIDs(3, f.kept[2], f.kept[1], f.kept[0])
			case "listWorkspaceIssues":
				r.check = windowPageIDs(3, f.kept[2], f.kept[1], f.kept[0])
			case "listDrafts":
				r.check = windowPageIDs(2, f.noProject, f.qDraft)
			case "getIntakeCounts":
				r.check = windowCounts(f.q, 1)
			}
		}
		requests = append(requests, r)
	}
	return requests
}

// A missing visibility check must fail while rows still exist, and a worker's
// changes cannot alter any caller-visible byte after the deletion commits.
func TestIssueDeletionWindowAnswersAreStable(t *testing.T) {
	t.Parallel()
	for _, workspace := range []bool{false, true} {
		t.Run(map[bool]string{false: "project", true: "workspace"}[workspace], func(t *testing.T) {
			f := newDeletionWindowFixture(t)
			requests := f.requests(t, workspace)
			requests = append(requests, f.pageRequests(t, workspace)...)
			requests = append(requests, f.boundaryRequests(t, workspace)...)
			complete := f.suspend(t, workspace)
			before := make([]wholeAnswer, len(requests))
			sampled := make([]bool, len(requests))
			for i, r := range requests {
				sampled[i] = t.Run(caseName("pending/"+r.name, nil), func(t *testing.T) { before[i] = r.checked(t, f.w) })
			}
			if !workspace {
				f.unassignedWrites(t)
			}
			complete()
			for i, r := range requests {
				t.Run(caseName("completed/"+r.name, nil), func(t *testing.T) {
					if got := r.checked(t, f.w); sampled[i] && got != before[i] {
						t.Fatalf("answer changed after worker completion:\n%+v\n%+v", got, before[i])
					}
				})
			}
			if !workspace {
				f.unassignedWrites(t)
			}
		})
	}
}

// windowCounts checks the answer of getIntakeCounts: project alone, with
// pending work items pending; the deleted project, whose intake is on and
// holds one pending, is not listed.
func windowCounts(project uuid.UUID, pending int64) func(*testing.T, string) {
	return func(t *testing.T, body string) {
		t.Helper()
		if got, want := countsIn(t, body), []answeredCount{{ProjectID: project, Pending: pending}}; !slices.Equal(got, want) {
			t.Fatalf("counts=%+v want %+v; %s", got, want, body)
		}
	}
}

func windowField(want string) func(*testing.T, string) {
	return func(t *testing.T, body string) {
		t.Helper()
		if got := refusalOf(t, []byte(body), false); got != "validation_failed "+want {
			t.Fatalf("fields=%s want %s", got, want)
		}
	}
}
