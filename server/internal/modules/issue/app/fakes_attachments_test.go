package app_test

import (
	"context"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue/app"
)

// Old issue-only unit fixtures have no assets. Production and bootstrap tests
// always use the actual asset reader; count-specific unit tests inject values.
type noIssueAttachments struct{}

func (noIssueAttachments) CountIssueAttachments(_ context.Context, ids []uuid.UUID) ([]app.AttachmentCount, error) {
	rows := make([]app.AttachmentCount, len(ids))
	for n, id := range ids {
		rows[n].IssueID = id
	}
	return rows, nil
}
