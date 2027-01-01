package mcp

import (
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/mcp/app"
)

type ReferenceBox = app.ReferenceBox

func (Contracts) CanReview(r OperationRecord, box ReferenceBox, active map[uuid.UUID]Limit) bool {
	return app.CanReview(r, box, active)
}
func (Contracts) OperationSummary(r OperationRecord, box ReferenceBox) ([]string, error) {
	return app.OperationSummary(r, box)
}
