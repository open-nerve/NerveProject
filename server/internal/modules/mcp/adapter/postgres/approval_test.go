package postgresadapter_test

import (
	"context"
	"errors"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/mcp/app"
)

func waiting() app.OperationRecord {
	op := intent()
	op.ApprovalRequired = true
	op.HighRisk = true
	op.Status = "approval_required"
	return op
}
func subject(op app.OperationRecord) app.OperationApproval {
	return app.OperationApproval{UserID: op.Binding.User, SessionID: uuid.NewV7(), BrowserKey: digest("e"), BrowserEpoch: 3}
}
func (f fixture) bind(t *testing.T, op app.OperationRecord, p app.OperationApproval) error {
	t.Helper()
	return f.tx.WithinTx(t.Context(), func(ctx context.Context) error { return f.s.BindApproval(ctx, p.UserID, op.ID, op.PlanDigest, p, at) })
}
func (f fixture) decide(t *testing.T, op app.OperationRecord, a *app.OperationApproval, now time.Time) error {
	t.Helper()
	return f.tx.WithinTx(t.Context(), func(ctx context.Context) error {
		return f.s.RecordDecision(ctx, op.Binding.User, op.ID, op.PlanDigest, a, now)
	})
}
func TestMCPOwnerApproval(t *testing.T) {
	t.Parallel()
	f := setup(t)
	op := waiting()
	ctx := t.Context()
	if _, _, err := f.s.Create(ctx, op); err != nil {
		t.Fatal(err)
	}
	b := op.Binding
	p := subject(op)
	if _, err := f.s.Claim(ctx, b, op.ID, at, at.Add(time.Minute)); err == nil {
		t.Fatal("unapproved plan was executable")
	}
	if err := f.s.BindApproval(ctx, b.User, op.ID, op.PlanDigest, p, at); err == nil {
		t.Fatal("bound outside transaction")
	}
	if err := f.s.RecordDecision(ctx, b.User, op.ID, op.PlanDigest, nil, at); err == nil {
		t.Fatal("decided outside transaction")
	}
	f.recover(t, at.Add(time.Minute), 0)
	pending, err := f.s.ListPending(ctx, b.User, at, 10)
	if err != nil || len(pending) != 1 || pending[0].ID != op.ID {
		t.Fatal("pending approval unavailable")
	}
	for _, args := range []struct {
		user, connection uuid.UUID
		count            int
	}{
		{b.User, b.Connection, 1}, {b.User, uuid.Nil(), 1}, {b.User, uuid.NewV7(), 0}, {uuid.NewV7(), uuid.Nil(), 0},
	} {
		list, err := f.s.ListOwned(ctx, args.user, args.connection, 5)
		if err != nil || len(list) != args.count {
			t.Fatal("incorrect ownership projection")
		}
	}
	if err := f.bind(t, op, p); err != nil {
		t.Fatal(err)
	}
	if err := f.bind(t, op, p); err != nil {
		t.Fatal("refresh of original page failed")
	}
	a := p
	a.ApprovedAt, a.ExpiresAt = at.Add(time.Minute), at.Add(6*time.Minute)
	for _, change := range []string{"epoch", "session", "browser", "user", "digest", "proof"} {
		bad, wrong := a, op
		switch change {
		case "epoch":
			bad.BrowserEpoch++
		case "session":
			bad.SessionID = uuid.NewV7()
		case "browser":
			bad.BrowserKey = digest("b")
		case "user":
			bad.UserID = uuid.NewV7()
		case "digest":
			wrong.PlanDigest = digest("f")
		case "proof":
			bad.ExpiresAt = bad.ExpiresAt.Add(time.Second)
		}
		if err := f.decide(t, wrong, &bad, a.ApprovedAt); err == nil {
			t.Errorf("accepted changed %s", change)
		}
		if change != "proof" {
			bad.ApprovedAt = time.Time{}
			if err := f.bind(t, wrong, bad); err == nil {
				t.Errorf("rebound changed %s", change)
			}
		}
	}
	if err := f.decide(t, op, &a, a.ApprovedAt); err != nil {
		t.Fatal(err)
	}
	if err := f.decide(t, op, &a, a.ApprovedAt); err == nil {
		t.Fatal("approval consumed twice")
	}
	got := f.view(t, op, a.ApprovedAt, "prepared", 0)
	if got.Approval == nil || !got.Approval.ApprovedAt.Equal(a.ApprovedAt) || got.Approval.BrowserEpoch != p.BrowserEpoch {
		t.Fatal("approval facts changed")
	}
	if _, err := f.s.Claim(ctx, b, op.ID, a.ExpiresAt, a.ExpiresAt.Add(time.Minute)); !errors.Is(err, app.ErrOperationExpired) {
		t.Fatal("claimed expired proof")
	}
	if _, err := f.s.Cleanup(ctx, a.ExpiresAt, 5); err != nil {
		t.Fatal(err)
	}
	got = f.view(t, op, a.ExpiresAt, "failed", 0)
	if len(got.Plan) != 0 || got.FailureCode != "expired" {
		t.Fatal("expired proof retained execution material")
	}
}

func TestMCPApprovalRollbackAndExpiry(t *testing.T) {
	t.Parallel()
	f := setup(t)
	ctx := t.Context()
	for _, deny := range []bool{false, true} {
		op := waiting()
		if _, _, err := f.s.Create(ctx, op); err != nil {
			t.Fatal(err)
		}
		if err := f.bind(t, op, subject(op)); err != nil {
			t.Fatal(err)
		}
		fault := errors.New("decision rollback")
		err := f.tx.WithinTx(ctx, func(ctx context.Context) error {
			if err := f.s.RecordDecision(ctx, op.Binding.User, op.ID, op.PlanDigest, nil, at); err != nil {
				return err
			}
			return fault
		})
		if !errors.Is(err, fault) {
			t.Fatal("decision not rolled back")
		}
		f.view(t, op, at, "approval_required", 0)
		if deny {
			if err := f.decide(t, op, nil, at); err != nil {
				t.Fatal(err)
			}
		} else {
			if err := f.decide(t, op, nil, op.ExpiresAt); !errors.Is(err, app.ErrOperationExpired) {
				t.Fatal("decision accepted at expiry")
			}
			if _, err := f.s.Cleanup(ctx, op.ExpiresAt, 10); err != nil {
				t.Fatal(err)
			}
		}
		got := f.view(t, op, op.ExpiresAt, "failed", 0)
		if len(got.Plan) != 0 {
			t.Fatal("unneeded parameters retained")
		}
	}
}
