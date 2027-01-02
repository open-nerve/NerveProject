package mcp

import (
	"time"

	"github.com/open-nerve/NerveProject/server/internal/modules/mcp/app"
)

func (Contracts) OpenPlan(r OperationRecord, box ReferenceBox) (OperationPlan, error) {
	return app.OpenPlan(r, box)
}

func (Contracts) HandoffKind(r OperationRecord, box ReferenceBox) string {
	return app.HandoffKind(r, box)
}
func (Contracts) HandoffReview(r OperationRecord, box ReferenceBox, active OperationScope, subject OperationApproval, now time.Time) ([]string, error) {
	return app.HandoffReview(r, box, active, subject, now)
}
