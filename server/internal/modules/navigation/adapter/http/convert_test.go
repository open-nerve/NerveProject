package httpadapter

import (
	"testing"

	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver/apigen"
	"github.com/open-nerve/NerveProject/server/internal/shared"
	"github.com/open-nerve/NerveProject/server/internal/shared/sharedtest"
)

func TestEveryFieldOfASavedListCrosses(t *testing.T) {
	sharedtest.EveryFieldCrosses(t, filtersOut, filtersIn)
	sharedtest.EveryFieldCrosses(t, logoOut, logoIn)
	sharedtest.EveryFieldCrosses(t, displayFiltersOut, func(d apigen.IssueListDisplayFilters) shared.ListDisplayFilters { return *displayFiltersIn(&d) })
}
