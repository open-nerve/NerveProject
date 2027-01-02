package app

import "time"

// ValidSettlement prevents a caller from claiming a business outcome which
// contradicts committed receipts, even after an interrupted response.
func ValidSettlement(op OperationRecord, status string) bool {
	n := len(op.Receipts)
	switch status {
	case "ok", "unchanged":
		if n != op.StepCount {
			return false
		}
		return status == completeStatus(op)
	case "partial":
		return n > 0 && n < op.StepCount
	case "prepared", "failed":
		return n == 0
	case "unknown":
		return n < op.StepCount
	}
	return false
}
func completeStatus(op OperationRecord) string {
	for _, r := range op.Receipts {
		if r.Status == "ok" {
			return "ok"
		}
	}
	return "unchanged"
}

// RecoveryDecision is called only after fencing the old execution and
// reading its receipts in a fresh statement in that same transaction.
func RecoveryDecision(op OperationRecord, now, retainUntil time.Time) (status, code string, end bool) {
	n := len(op.Receipts)
	if n == op.StepCount {
		return completeStatus(op), "", true
	}
	if op.External || !now.Before(retainUntil) {
		return "unknown", "unverified", true
	}
	expired := !now.Before(op.ExpiresAt) || op.ApprovalRequired && (op.Approval == nil || !now.Before(op.Approval.ExpiresAt))
	if expired {
		if n == 0 {
			return "failed", "expired", true
		}
		return "partial", "expired", true
	}
	if n > 0 {
		return "partial", "", false
	}
	return "prepared", "", false
}
