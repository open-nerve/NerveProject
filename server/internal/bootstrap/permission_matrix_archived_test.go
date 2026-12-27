package bootstrap

import (
	"maps"
	"net/http"
	"slices"
	"testing"

	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver/apitest"
)

// notRefusedArchived are the writes of a work item or of its files that no
// archived work item refuses, and why.
var notRefusedArchived = map[string]string{
	"createIssue":       "it makes a work item",
	"submitIntakeIssue": "it makes a work item",
	"createDraft":       "a draft is no work item",
	"updateDraft":       "a draft is no work item",
	"deleteDraft":       "a draft is no work item",
	"publishDraft":      "a draft is no work item, and publishing it makes one",
	"archiveIssue":      "archived again, it stays as it is",
	"unarchiveIssue":    "it takes the work item out of the archive",
	"deleteIssue":       "an archived work item is deleted as any other (M4 design 3.8)",
	"subscribeIssue":    "the subscription is the caller's, not the work item's (M7 P1a spec R3)",
	"unsubscribeIssue":  "the subscription is the caller's, not the work item's (M7 P1a spec R3)",
	"triageIntakeIssue": "only an accepted work item leaves the triage state, and may be archived; it is triaged no more",
	"updateIntakeIssue": "only an accepted work item leaves the triage state, and may be archived; its edit is refused, 409 issue.intake_closed",
	"deleteIntakeIssue": "of an accepted work item, archived since or not, it deletes the intake row alone (M7 P2b spec 2.5)",
}

// Each write of the issue module, or of the asset module, whose files hang
// from work items too (an operation tagged issue or asset that is not a GET),
// has a row where an archived work item refuses it, 409 issue.archived, but
// those notRefusedArchived lists, and each it lists is such a write without
// one. The issue module's lock refuses a write in the archive unless the write
// says otherwise (issue/app/archived.go); here one that says so, or that does
// not go through that lock, is asked for its row.
func TestEachWorkItemWriteHasAnArchivedMatrixRow(t *testing.T) {
	t.Parallel()
	refused := map[string]bool{}
	for _, r := range matrixRows() {
		if slices.Contains(slices.Collect(maps.Values(r.cells)), cellIssueArchived) {
			refused[r.op] = true
		}
	}
	writes := map[string]bool{}
	for _, op := range apitest.Load(t).Operations() {
		if (slices.Contains(op.Tags, "issue") || slices.Contains(op.Tags, "asset")) && op.Method != http.MethodGet {
			writes[op.ID] = true
		}
	}
	for _, id := range slices.Sorted(maps.Keys(writes)) {
		_, listed := notRefusedArchived[id]
		switch {
		case listed && refused[id]:
			t.Errorf("the write %s has a row where an archived work item refuses it, and is listed as never so refused", id)
		case !listed && !refused[id]:
			t.Errorf("the write %s has no row where an archived work item refuses it (409 issue.archived)", id)
		}
	}
	for _, id := range slices.Sorted(maps.Keys(notRefusedArchived)) {
		if !writes[id] {
			t.Errorf("%s, listed as never refused for an archived work item, is no write of the issue or the asset module", id)
		}
	}
}
