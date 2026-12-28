package app

import (
	"slices"
	"testing"

	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver/apitest"
)

// The contract names every layout a page is shown in, the calendar's too,
// and no other.
func TestTheContractNamesTheLayouts(t *testing.T) {
	contract := apitest.Load(t)
	pages := slices.Compact(slices.Sorted(slices.Values(slices.Concat(projectSettings.layouts, workspaceSettings.layouts))))
	for _, tt := range []struct {
		schema string
		takes  []string
	}{
		{"IssueListDisplayFilters", pages}, {"IssueListCalendar", slices.Sorted(slices.Values(calendarLayouts))},
	} {
		t.Run(tt.schema, func(t *testing.T) {
			if got := slices.Sorted(slices.Values(contract.Enum(t, tt.schema, "layout"))); !slices.Equal(got, tt.takes) {
				t.Errorf("the contract's words of %s.layout are %q; the server takes %q", tt.schema, got, tt.takes)
			}
		})
	}
}
