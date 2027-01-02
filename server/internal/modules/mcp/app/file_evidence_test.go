package app

import (
	"testing"
	"uuid"
)

func TestFileRecoveryMustProvePublication(t *testing.T) {
	f := FileReservation{OperationID: uuid.NewV7(), TargetID: uuid.NewV7(), CandidateID: uuid.NewV7()}
	for tool, right := range map[string]string{"attach_file": "F.upload", "manage_file": "F.copy"} {
		rc := StepReceipt{Code: right, Status: "ok", Resources: []uuid.UUID{uuid.NewV7(), f.TargetID}}
		op := OperationRecord{ID: f.OperationID, Tool: tool, External: true, StepCount: 1, Receipts: []StepReceipt{rc}}
		check := func(proof bool, want string) {
			t.Helper()
			if v, _, end := PublicationDecision(op, f, proof); v != want || !end {
				t.Errorf("%s expected %s got %s", tool, want, v)
			}
		}
		check(true, "ok")
		check(false, "unknown")
		op.Receipts[0].Code = "F.open"
		check(true, "unknown")
		op.Receipts[0].Code = right
		op.Receipts[0].Resources[1] = uuid.NewV7()
		check(true, "unknown")
		op.Receipts = nil
		check(true, "unknown")
	}
}
