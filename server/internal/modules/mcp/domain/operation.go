package domain

import (
	"strings"
	"time"
)

// An executable plan is persisted before it can be leased. Preview is
// transient. Only interactive continuation can claim a keyless preparation.
func BeginOperation(preview, approval bool, key string) (string, bool) {
	if preview {
		return "previewed", false
	}
	if key != "" && !ValidRequestKey(key) {
		return "needs_input", false
	}
	if approval {
		return "approval_required", false
	}
	return "prepared", key != ""
}

func ValidRequestKey(key string) bool {
	if len(key) < 1 || len(key) > 64 {
		return false
	}
	for _, c := range key {
		if !(c >= 'A' && c <= 'Z' || c >= 'a' && c <= 'z' || c >= '0' && c <= '9' || strings.ContainsRune("-_:.~", c)) {
			return false
		}
	}
	return true
}

// Storage fences the same transition inside its claim transaction. A lease
// timeout alone never makes pending or unknown eligible for resumption.
type OperationState struct {
	Status                 string
	Expires, ApprovalUntil time.Time
	NeedsApproval          bool
}

func (s OperationState) CanClaim(now time.Time) bool {
	return (s.Status == "prepared" || s.Status == "partial") && now.Before(s.Expires) && (!s.NeedsApproval || now.Before(s.ApprovalUntil))
}
func (s OperationState) CanApprove(now time.Time) bool {
	return s.Status == "approval_required" && s.NeedsApproval && now.Before(s.Expires)
}
