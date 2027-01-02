package app

import (
	"strings"
	"time"
	"uuid"
)

func OpenPlan(r OperationRecord, box ReferenceBox) (OperationPlan, error) { return openPlan(r, box) }

// External also covers a copy whose storage call runs outside the transaction.
// Approval may authorize a copy, but the browser can never start or reroute it.
func externalAction(r OperationRecord, box ReferenceBox) string {
	if !r.External || !r.ApprovalRequired || r.StepCount != 1 {
		return ""
	}
	p, err := openPlan(r, box)
	if err != nil || !p.External || !p.Approval || p.Continue {
		return ""
	}
	s := p.Steps[0].Command
	if s.Workspace != r.Binding.Workspace {
		return ""
	}
	switch {
	case r.HighRisk && r.Tool == "manage_webhook" && s.Area == "admin_hook" && (s.Right == "H.create" || s.Right == "H.rotate"):
		return "webhook"
	case r.HighRisk && r.Tool == "manage_invitations" && s.Area == "admin_member" && s.Right == "M.invite":
		return "invitations"
	case r.Tool == "update_notifications" && s.Area == "notifications" && s.Right == "N.mark_all":
		return "notifications"
	case r.Tool == "get_files" && s.Area == "files" && s.Right == "F.open":
		return "open"
	case r.Tool == "attach_file" && s.Area == "files" && s.Right == "F.upload":
		return "upload"
	case r.Tool == "manage_file" && s.Area == "files" && s.Right == "F.copy":
		return "copy"
	}
	return ""
}
func HandoffKind(r OperationRecord, box ReferenceBox) string {
	kind := externalAction(r, box)
	if kind == "copy" {
		return ""
	}
	return kind
}

// HandoffReview runs after the approval transition. It never creates or
// replaces that decision. The business transaction checks it again.
func HandoffReview(r OperationRecord, box ReferenceBox, active OperationScope, subject OperationApproval, now time.Time) ([]string, error) {
	stamp := r.Approval
	if r.Status != "prepared" || stamp == nil || len(r.Receipts) != 0 || stamp.ApprovedAt.IsZero() || stamp.ApprovedAt.After(now) ||
		stamp.ApprovedAt.Before(r.CreatedAt) || r.HighRisk && stamp.ExpiresAt.After(stamp.ApprovedAt.Add(5*time.Minute)) ||
		!now.Before(stamp.ExpiresAt) || !now.Before(r.ExpiresAt) || stamp.ExpiresAt.After(r.ExpiresAt) ||
		subject.UserID != r.Binding.User || subject.SessionID == uuid.Nil() || subject.BrowserEpoch < 1 || len(subject.BrowserKey) != 64 ||
		stamp.UserID != subject.UserID || stamp.SessionID != subject.SessionID || stamp.BrowserEpoch != subject.BrowserEpoch ||
		stamp.BrowserKey != subject.BrowserKey || HandoffKind(r, box) == "" || !CanReview(r, box, active) {
		return nil, ErrOperationState
	}
	changes, err := OperationSummary(r, box)
	if err != nil || len(changes) != 1 || strings.TrimSpace(changes[0]) == "" {
		return nil, ErrOperationState
	}
	return changes, nil
}
