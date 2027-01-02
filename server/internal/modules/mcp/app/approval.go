package app

import (
	"strings"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/mcp/domain"
)

// ReviewApproval is called under the grant and operation locks, both for
// presentation and for a decision. Only the immutable server plan supplies
// display text and required fields. Only registered external steps may proceed.
func ReviewApproval(r OperationRecord, box ReferenceBox, active OperationScope, subject OperationApproval, now time.Time) ([]string, error) {
	state := domain.OperationState{Status: r.Status, NeedsApproval: r.ApprovalRequired, Expires: r.ExpiresAt}
	if !state.CanApprove(now) || r.External && externalAction(r, box) == "" || r.CreatedAt.After(now) || r.ExpiresAt.After(r.CreatedAt.Add(10*time.Minute)) ||
		subject.UserID != r.Binding.User || subject.SessionID == uuid.Nil() || len(subject.BrowserKey) != 64 || subject.BrowserEpoch < 1 ||
		len(r.Receipts) != 0 || !CanReview(r, box, active) {
		return nil, ErrOperationState
	}
	if previous := r.Approval; previous != nil && (!previous.ApprovedAt.IsZero() || previous.UserID != subject.UserID ||
		previous.SessionID != subject.SessionID || previous.BrowserEpoch != subject.BrowserEpoch || previous.BrowserKey != subject.BrowserKey) {
		return nil, ErrOperationState
	}
	changes, err := OperationSummary(r, box)
	if err != nil {
		return nil, err
	}
	for _, change := range changes {
		if strings.TrimSpace(change) == "" {
			return nil, ErrOperationState
		}
	}
	return changes, nil
}
