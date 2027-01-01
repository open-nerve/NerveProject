package mcp

import (
	"time"

	"github.com/open-nerve/NerveProject/server/internal/modules/mcp/app"
)

func (Contracts) ReviewApproval(r OperationRecord, box ReferenceBox, active OperationScope, subject OperationApproval, now time.Time) ([]string, error) {
	return app.ReviewApproval(r, box, active, subject, now)
}
