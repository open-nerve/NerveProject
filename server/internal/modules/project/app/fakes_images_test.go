package app_test

import (
	"context"
	"errors"
	"fmt"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/project/app"
	"github.com/open-nerve/NerveProject/server/internal/shared"
	"github.com/open-nerve/NerveProject/server/internal/shared/sharedtest"
)

// Legacy fixtures have no cover rows. Never manufacture a signed success if
// one appears: actual image binding and bytes are tested through the full API.
type noProjectImages struct{ clock app.Clock }

func (f noProjectImages) LockImageBindings(ctx context.Context, q app.CoverImageChange) (time.Time, error) {
	if ctx.Value(inTxKey{}) != true || q.Current != nil || q.Next != nil {
		return time.Time{}, errors.New("invalid no-image fixture binding")
	}
	return f.clock.Now(), nil
}
func (noProjectImages) ApplyImageBindings(ctx context.Context, q app.CoverImageChange, _ time.Time) error {
	if ctx.Value(inTxKey{}) != true || q.Current != nil || q.Next != nil {
		return errors.New("invalid no-image fixture apply")
	}
	return nil
}
func (noProjectImages) ReadProjectImages(ctx context.Context, _ uuid.UUID, refs []app.ProjectImageReference) (map[uuid.UUID]app.ImageURL, error) {
	if ctx.Value(inTxKey{}) != true {
		return nil, errors.New("fixture signing outside transaction")
	}
	for _, ref := range refs {
		if ref.CoverImageAssetID != nil {
			return nil, errors.New("unexpected image in legacy fixture")
		}
	}
	return nil, nil
}

type imageCaller struct{ log *callLog }

func (f imageCaller) LockCaller(ctx context.Context, a shared.Actor, _ time.Time) error {
	f.log.add(ctx, "LockCaller %s", a.UserID)
	return nil
}

// callerCheck logs whose credential it is asked of, and answers err.
type callerCheck struct {
	log *callLog
	err error
}

func (f callerCheck) CheckCaller(ctx context.Context, a shared.Actor, at time.Time) error {
	f.log.add(ctx, "CheckCaller %s at %s", a.UserID, at.Format(time.RFC3339Nano))
	return f.err
}

// checkedCaller are the calls a read by user begins with: its snapshot, the
// time and his credential.
func checkedCaller(user uuid.UUID) []string {
	return []string{"Begin", "Now", fmt.Sprintf("CheckCaller %s at %s", user, clockNow.Format(time.RFC3339Nano))}
}

// wantReadTo checks that calls, those of a read that begins with
// checkedCaller, stopped at at (lockPath.WantGotTo).
func wantReadTo(t *testing.T, calls []string, at string) {
	t.Helper()
	if at == sharedtest.AtItsInput {
		lockPath.WantGotTo(t, calls)
		return
	}
	lockPath.WantGotTo(t, calls, "Begin", "Now", "CheckCaller", at)
}

type imageGate struct{ log *callLog }

func (f imageGate) Enter(ctx context.Context, ids ...uuid.UUID) (func(), error) {
	f.log.add(ctx, "Enter %v", ids)
	return func() { f.log.calls = append(f.log.calls, fmt.Sprintf("Leave %v", ids)) }, nil
}

// decidedAfterHim are decided of a write that answers with images: it locks its
// caller's account first, his credential checked at the first reading of the
// clock.
func decidedAfterHim(user, project uuid.UUID, action shared.Action) []string {
	return append([]string{"Begin", "Now", "LockCaller " + user.String()}, decided(user, project, action)[1:]...)
}
