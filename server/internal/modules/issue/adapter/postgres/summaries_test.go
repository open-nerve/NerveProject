package postgresadapter

import (
	"reflect"
	"strings"
	"testing"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue/adapter/postgres/gen"
)

// No statement that answers a list's rows reads a description, up to half a
// million characters a work item, which no list shows: a page of a hundred
// long ones is not read to be dropped.
func TestNoListReadsADescription(t *testing.T) {
	for _, row := range []any{gen.UnfilteredIssueSummariesRow{}, gen.SubIssuesRow{}, gen.ListIssuesRow{}, gen.SearchIssuesRow{}, gen.ListIntakeIssuesRow{}} {
		for f := range reflect.TypeOf(row).Fields() {
			if strings.HasPrefix(f.Name, "Description") {
				t.Errorf("%T has %s, which its answer does not show", row, f.Name)
			}
		}
	}
}
