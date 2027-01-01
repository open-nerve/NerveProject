package app

import (
	"context"
	"time"
	"uuid"
)

// The durable reservation is written in the asset-creation transaction.
// A lost response never selects a fresh target for the same operation.
type FileReservation struct {
	OperationID, TargetID, CandidateID uuid.UUID
	LeaseUntil                         time.Time
}
type FileStore interface {
	ReserveFile(context.Context, FileReservation) error
	ReservedFile(context.Context, uuid.UUID) (FileReservation, error)
}
type FileEvidence func(context.Context, uuid.UUID, uuid.UUID) (bool, error)

type PublicationChecks struct{ Copy, Upload FileEvidence }

// No claim can race this check after fencing. Positive evidence requires
// publication of this exact immutable candidate and its transaction receipt.
func PublicationDecision(op OperationRecord, f FileReservation, published bool) (string, string, bool) {
	right := map[string]string{"attach_file": "F.upload", "manage_file": "F.copy"}[op.Tool]
	if right != "" && op.External && f.OperationID == op.ID && f.TargetID != uuid.Nil() && f.CandidateID != uuid.Nil() && published && len(op.Receipts) == 1 && op.StepCount == 1 {
		rc := op.Receipts[0]
		if rc.Step == 0 && rc.Code == right && rc.Status == "ok" && len(rc.Resources) == 2 && rc.Resources[len(rc.Resources)-1] == f.TargetID {
			return "ok", "", true
		}
	}
	return "unknown", "unverified", true
}
