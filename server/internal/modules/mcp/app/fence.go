package app

import (
	"context"
	"errors"
	"slices"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// Qualification identifies a stable workspace/user guard, never a transient
// membership row. Any change to a role or membership needs exclusive access.
type Qualification struct {
	WorkspaceID, UserID uuid.UUID
	Exclusive           bool
}

// StepFence binds one delegated write in an existing workspace. The command
// supplies server-side facts after its native locks, including all other
// people its decision depends on. Only steps consuming browser approval
// include a browser locator digest and generation.
type StepFence struct {
	Caller       Qualification
	Dependencies []Qualification
	BrowserKey   string
	BrowserEpoch int64
	GrantID      uuid.UUID
	GrantVersion int64
	OperationID  uuid.UUID
	LeaseEpoch   int64
	Step         int
}

// FencePort is bound to the native write transaction. Protection lasts to
// commit or rollback, not just to the end of Protect. Browser, grant and
// lease use shared protection against replacement. The unique step receipt
// is reserved exclusively, including when its row does not yet exist.
type FencePort interface {
	ProtectQualification(context.Context, Qualification) error
	ProtectBrowser(context.Context, string) error
	ProtectGrant(context.Context, uuid.UUID) error
	ProtectLease(context.Context, uuid.UUID) error
	ProtectReceipt(context.Context, uuid.UUID, int) error
	// RecheckCurrent executes fresh statements under the acquired locks:
	// native actor, roles, membership generations, target and actual effects,
	// credentials, approval, grant, lease, and absence of a committed receipt.
	// Never read an earlier snapshot or wait for a new resource lock here.
	RecheckCurrent(context.Context, StepFence) error
}

// Protect is called once inside a native write, after its last business lock.
// It must not enter a gate, start a transaction, wait for user action or
// perform external I/O. A failure aborts the step. A success still requires
// the effect, native events and receipt to use this same transaction.
func (f StepFence) Protect(ctx context.Context, p FencePort) error {
	actor, err := shared.RequireActor(ctx)
	if err != nil {
		return err
	}
	if actor.UserID != f.Caller.UserID {
		return shared.Forbidden()
	}
	if f.GrantID == uuid.Nil() || f.GrantVersion <= 0 || f.OperationID == uuid.Nil() || f.LeaseEpoch <= 0 || f.Step < 0 ||
		f.BrowserEpoch < 0 || (f.BrowserKey == "") != (f.BrowserEpoch == 0) {
		return errors.New("invalid delegated step binding")
	}
	rows := append([]Qualification{f.Caller}, f.Dependencies...)
	for _, q := range rows {
		if q.WorkspaceID == uuid.Nil() || q.UserID == uuid.Nil() {
			return errors.New("invalid workspace qualification")
		}
	}
	slices.SortFunc(rows, compareQualification)
	for i, q := range rows {
		if i+1 < len(rows) && compareQualification(q, rows[i+1]) == 0 {
			rows[i+1].Exclusive = rows[i+1].Exclusive || q.Exclusive
			continue
		}
		if err := p.ProtectQualification(ctx, q); err != nil {
			return err
		}
	}
	if f.BrowserKey != "" {
		if err := p.ProtectBrowser(ctx, f.BrowserKey); err != nil {
			return err
		}
	}
	if err := p.ProtectGrant(ctx, f.GrantID); err != nil {
		return err
	}
	if err := p.ProtectLease(ctx, f.OperationID); err != nil {
		return err
	}
	if err := p.ProtectReceipt(ctx, f.OperationID, f.Step); err != nil {
		return err
	}
	return p.RecheckCurrent(ctx, f)
}

func compareQualification(a, b Qualification) int {
	if cmp := a.WorkspaceID.Compare(b.WorkspaceID); cmp != 0 {
		return cmp
	}
	return a.UserID.Compare(b.UserID)
}
