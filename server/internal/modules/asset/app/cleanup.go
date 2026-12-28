package app

import (
	"cmp"
	"context"
	"errors"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/asset/domain"

	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// Stage is what a sweep is at. A cleanup goes through StageRows, StageObjects
// and StageTemporary to StageDone; the deletion of a scope's files has
// StageScope alone. The words are kept in the jobs' rows between their runs.
type Stage string

const (
	StageRows      Stage = "rows"
	StageObjects   Stage = "objects"
	StageTemporary Stage = "tmp"
	StageDone      Stage = "done"
	StageScope     Stage = "scope"
)

// SweepCursor is where a sweep stands: After is the last row of StageRows and
// of StageScope, Token the store's page of StageObjects and of StageTemporary,
// ObjectAfter the last object of that page. Cutoff is the business moment the
// rows are held to, RuntimeCutoff the wall clock's that the store's files are.
type SweepCursor struct {
	Version       int              `json:"version"`
	Stage         Stage            `json:"stage"`
	After         uuid.UUID        `json:"after"`
	Token         string           `json:"token"`
	ObjectAfter   domain.ObjectKey `json:"object_after"`
	Cutoff        time.Time        `json:"cutoff"`
	RuntimeCutoff time.Time        `json:"runtime_cutoff"`
}
type SweepResult struct {
	Cursor  SweepCursor `json:"cursor"`
	Scanned int         `json:"scanned"`
	Removed int         `json:"removed"`
	Failed  int         `json:"failed"`
	// Failure is the first failure the sweep went on past (passOver).
	Failure  string `json:"failure,omitempty"`
	Complete bool   `json:"complete"`
}

// passOver notes a failure of the storage that the sweep goes on past: an
// object it cannot delete, an inventory it cannot read. Stopping there would
// keep every cycle, each of which starts over, from all that is behind it.
func (r *SweepResult) passOver(err error) {
	r.Failed++
	r.Failure = cmp.Or(r.Failure, StorageCause(err).Error())
}

type CleanupDeps struct {
	Rows                     RecoveryReader
	References               AssetSetReader
	Locks                    AssetLocker
	Writer                   MetadataWriter
	Parents                  ParentDeletionReader
	Objects                  ObjectDeleter
	Inventory                ObjectLister
	Temporary                TemporaryCleaner
	Tx                       shared.TxManager
	Clock                    Clock
	RuntimeNow               func() time.Time
	Batch                    int
	Budget, OperationTimeout time.Duration
	PurgeAfter               time.Duration
}
type Cleanup struct{ d CleanupDeps }

func NewCleanup(d CleanupDeps) *Cleanup { return &Cleanup{d: d} }
func (u *Cleanup) Execute(ctx context.Context, cursor SweepCursor) (SweepResult, error) {
	result := SweepResult{Cursor: cursor}
	if u.d.Batch < 1 || u.d.Batch > 1000 || u.d.Budget <= 0 || u.d.OperationTimeout <= 0 || u.d.PurgeAfter <= 0 || u.d.Inventory == nil || u.d.Temporary == nil {
		return result, errors.New("invalid asset cleanup configuration")
	}
	if cursor.Version == 0 {
		if cursor != (SweepCursor{}) {
			return result, errors.New("uninitialized asset sweep has state")
		}
		cursor = SweepCursor{Version: 1, Stage: StageRows, Cutoff: u.d.Clock.Now().UTC(), RuntimeCutoff: u.d.RuntimeNow().Add(-24 * time.Hour).UTC()}
	}
	if !cursor.ValidCleanup() {
		return result, errors.New("invalid asset sweep cursor")
	}
	result.Cursor = cursor
	until := time.Now().Add(u.d.Budget)
	work, cancel := context.WithDeadline(ctx, until)
	defer cancel()
	for {
		if err := ctx.Err(); err != nil {
			return result, err
		}
		if work.Err() != nil {
			return result, nil
		}
		var err error
		switch result.Cursor.Stage {
		case StageRows:
			err = u.cleanRowsPage(work, &result, until)
		case StageObjects:
			err = u.cleanInventoryPage(work, &result)
		case StageTemporary:
			err = u.cleanTemporaryPage(work, &result)
		case StageDone:
			result.Complete = true
			return result, nil
		}
		if err != nil {
			if work.Err() == nil {
				result.Failed++
			}
			return sweepError(ctx, work, result, err)
		}
	}
}

func (u *Cleanup) cleanRowsPage(ctx context.Context, result *SweepResult, until time.Time) error {
	rows, err := u.d.Rows.ListRecovery(ctx, result.Cursor.After, u.d.Batch)
	if err != nil {
		return err
	}
	if len(rows) == 0 {
		result.Cursor.Stage, result.Cursor.After = StageObjects, uuid.Nil()
		return nil
	}
	if len(rows) > u.d.Batch {
		return errors.New("asset recovery page exceeds batch")
	}
	var parents []domain.ParentKey
	last := result.Cursor.After
	for _, a := range rows {
		if a.ID.Compare(last) <= 0 {
			return errors.New("asset recovery page is not ascending")
		}
		last = a.ID
		parents = append(parents, a.Placement.Parents()...)
	}
	facts, err := u.d.Parents.Deletions(ctx, parents)
	if err != nil {
		return err
	}
	for _, a := range rows {
		removed, attempted, err := u.cleanRow(ctx, a, facts, result.Cursor.Cutoff, until)
		result.Removed += removed
		if attempted {
			result.Cursor.After = a.ID
			result.Scanned++
		}
		if err != nil {
			if !attempted {
				return err
			}
			result.passOver(err)
		}
	}
	return nil
}
func sweepError(parent, work context.Context, result SweepResult, err error) (SweepResult, error) {
	if parent.Err() != nil {
		return result, parent.Err()
	}
	if work.Err() == context.DeadlineExceeded && errors.Is(err, context.DeadlineExceeded) {
		return result, nil
	}
	return result, err
}
