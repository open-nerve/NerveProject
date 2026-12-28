package app_test

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared/sharedtest"
)

// drainRow is a pending row as the fake keeps it: what Head reads of it, and when it is due.
type drainRow struct {
	app.HeadRow
	due time.Time
}

// drainFailure is a call of RecordFailure.
type drainFailure struct {
	at    time.Time
	after time.Duration
	final bool
}

// drainStore is the DrainStore.
//
// It does again in Go what these rules of the store's SQL say, so that a chain runs over several
// steps. Nothing compares the two: whoever changes a rule in adapter/postgres changes it here, and the test there that
// holds it tells which one it is.
//   - Beat, HoldsChain, Head and EndIfIdle answer only to the chain's token: TestOnlyTheTokenHoldsTheChain, which also
//     has EndIfIdle ask for a transaction.
//   - The head is the pending test delivery, then the due row of the earliest moment, then of the least id, here the
//     first added: TestHeadIsThePingThenTheDueRowsByMomentAndID.
//   - EndIfIdle keeps a chain with a head, and ends another with its earliest row's moment as wake_at:
//     TestEndIfIdleEndsAtTheEarliestRowOrKeepsTheChain.
//   - Reschedule counts an attempt, RecordStepError an error, 0 of a row gone, Finish deletes the row, EndDeliveries at
//     most its batch, the test delivery only when told: TestARowsAttemptsErrorsAndEnd.
//   - DisableForBacklog writes only a webhook that is on and undeleted:
//     TestDisableForBacklogTurnsOffOnlyAnUndeletedWebhookThatIsOn. DisableForOwner and DisableForSecret, besides, only
//     while the owner or the key judged is still its own: TestDisableWritesOnlyWhileTheFactItJudgedStands.
//
// RecordFailure and ClearFailures only note the call: which failure turns a webhook off is the store's alone
// (TestRecordFailureCountsEveryFailureAndJudgesTheWindowOnTheFinalOne).
type drainStore struct {
	*drainLog
	*drainRuntime
	// hook is the webhook HookForDelivery reads, found unless its row is gone; token, the chain's, none when zero; wake,
	// the chain's wake_at once it ended; rows, the pending rows in their order; added counts the rows added, which are
	// named by it.
	hook  app.DeliveryHook
	found bool
	token uuid.UUID
	wake  *time.Time
	rows  []*drainRow
	added int
	// The failures of HookForDelivery and RecordStepError; refuseLog's answer is InsertLog's, nil refuses none, and
	// unfinished are the failures of the next calls of Finish. beatHeld makes Beat answer held whatever the
	// token, as when the chain is reclaimed right after it.
	hookErr, stepErr error
	refuseLog        func(l app.DeliveryLog) error
	unfinished       []error
	beatHeld         bool
	// onDisable runs before DisableForOwner or DisableForSecret judges; atFence in EndIfIdle, after its lock.
	onDisable, atFence func()
	// What the drain did: the reasons it turned the webhook off for, its failures counted, its log rows, the delays of
	// its reschedules and of its rows' step errors.
	disabled              []domain.DisabledReason
	failures              []drainFailure
	logs                  []app.DeliveryLog
	rescheduled, backoffs []time.Duration
}

// add adds n rows, each alice's renaming of a work item of its own, never tried, due at the start.
func (s *drainStore) add(n int) []*drainRow {
	var added []*drainRow
	for range n {
		r := &drainRow{HeadRow: app.HeadRow{ID: uuid.NewV7(), EventID: uuid.NewV7(), EventType: "issue.updated", OccurredAt: moment.Add(-time.Minute),
			ActorID: &alice, Resource: domain.Resource{Kind: domain.KindIssue, ID: uuid.NewV7()},
			Changes: []byte(`[{"field": "name", "new_value": "New", "old_value": "Old"}]`)}, due: drainStart}
		s.added++
		s.names[r.ID] = fmt.Sprintf("r%d", s.added)
		s.rows, added = append(s.rows, r), append(added, r)
	}
	return added
}

// addPing adds bob's test delivery, named ping.
func (s *drainStore) addPing() *drainRow {
	r := &drainRow{HeadRow: app.HeadRow{ID: uuid.NewV7(), Ping: true, EventID: uuid.NewV7(), EventType: domain.TypePing, OccurredAt: moment,
		ActorID: &bob, Changes: []byte("[]")}, due: drainStart}
	s.names[r.ID] = "ping"
	s.rows = append(s.rows, r)
	return r
}

func (s *drainStore) row(id uuid.UUID) *drainRow {
	if i := slices.IndexFunc(s.rows, func(r *drainRow) bool { return r.ID == id }); i >= 0 {
		return s.rows[i]
	}
	return nil
}

// head is the pending test delivery, else the row due by now earliest, then the first added.
func (s *drainStore) head(now time.Time) *drainRow {
	var head *drainRow
	for _, r := range s.rows {
		switch {
		case r.Ping:
			return r
		case !r.due.After(now) && (head == nil || r.due.Before(head.due)):
			head = r
		}
	}
	return head
}

func (s *drainStore) Beat(ctx context.Context, _, chain uuid.UUID, _ time.Time) (bool, error) {
	s.note(ctx, "Beat")
	return chain == s.token || s.beatHeld, nil
}

func (s *drainStore) HoldsChain(ctx context.Context, _, chain uuid.UUID) (bool, error) {
	s.note(ctx, "HoldsChain")
	return chain == s.token, nil
}

func (s *drainStore) Head(ctx context.Context, _, chain uuid.UUID, now time.Time) (app.HeadRow, app.HeadState, error) {
	s.note(ctx, "Head")
	if chain != s.token {
		return app.HeadRow{}, app.HeadStale, nil
	}
	if r := s.head(now); r != nil {
		return r.HeadRow, app.HeadFound, nil
	}
	return app.HeadRow{}, app.HeadNone, nil
}

// EndIfIdle refuses to run outside a transaction, as the store does.
func (s *drainStore) EndIfIdle(ctx context.Context, _, chain uuid.UUID, now func() time.Time) (bool, bool, error) {
	s.note(ctx, "EndIfIdle")
	if !sharedtest.InTx(ctx) {
		return false, false, errors.New("ending a chain requires a transaction")
	}
	if s.atFence != nil {
		s.atFence()
	}
	switch {
	case chain != s.token:
		return false, true, nil
	case s.head(now()) != nil:
		return true, false, nil
	}
	s.token, s.wake = uuid.Nil(), nil
	for _, r := range s.rows {
		if due := r.due; !r.Ping && (s.wake == nil || due.Before(*s.wake)) {
			s.wake = &due
		}
	}
	return false, false, nil
}

func (s *drainStore) Finish(ctx context.Context, id uuid.UUID) error {
	s.note(ctx, "Finish %s", s.names[id])
	if len(s.unfinished) > 0 {
		err := s.unfinished[0]
		s.unfinished = s.unfinished[1:]
		return err
	}
	s.rows = slices.DeleteFunc(s.rows, func(r *drainRow) bool { return r.ID == id })
	return nil
}

func (s *drainStore) Reschedule(ctx context.Context, id uuid.UUID, at time.Time) error {
	s.note(ctx, "Reschedule %s", s.names[id])
	s.rescheduled = append(s.rescheduled, at.Sub(s.runtime))
	if r := s.row(id); r != nil {
		r.Attempts, r.due = r.Attempts+1, at
	}
	return nil
}

func (s *drainStore) RecordStepError(ctx context.Context, id uuid.UUID, at time.Time) (int, error) {
	s.note(ctx, "RecordStepError %s", s.names[id])
	r := s.row(id)
	if s.stepErr != nil || r == nil {
		return 0, s.stepErr
	}
	s.backoffs = append(s.backoffs, at.Sub(s.runtime))
	r.Errors, r.due = r.Errors+1, at
	return r.Errors, nil
}

func (s *drainStore) EndDeliveries(ctx context.Context, _ uuid.UUID, withPing bool, batch int) (int, error) {
	s.note(ctx, "EndDeliveries ping=%t batch=%d", withPing, batch)
	n := 0
	s.rows = slices.DeleteFunc(s.rows, func(r *drainRow) bool {
		ends := n < batch && (withPing || !r.Ping)
		if ends {
			n++
		}
		return ends
	})
	return n, nil
}

func (s *drainStore) DisableForBacklog(ctx context.Context, _ uuid.UUID) error {
	s.note(ctx, "DisableForBacklog")
	if s.hook.Active && s.hook.DeletedAt == nil {
		s.hook.Active, s.hook.DisabledReason = false, domain.DisabledBacklog
		s.disabled = append(s.disabled, domain.DisabledBacklog)
	}
	return nil
}

func (s *drainStore) HookForDelivery(ctx context.Context, _ uuid.UUID) (app.DeliveryHook, bool, error) {
	s.note(ctx, "HookForDelivery")
	return s.hook, s.found, s.hookErr
}

func (s *drainStore) DisableForOwner(ctx context.Context, _, owner uuid.UUID) (bool, error) {
	s.note(ctx, "DisableForOwner")
	return s.disable(domain.DisabledOwnerNotAdmin, func() bool { return owner == s.hook.OwnerID })
}

func (s *drainStore) DisableForSecret(ctx context.Context, _ uuid.UUID, keyID [16]byte) (bool, error) {
	s.note(ctx, "DisableForSecret")
	return s.disable(domain.DisabledSecretUnavailable, func() bool { return keyID == s.hook.SecretKeyID })
}

// disable writes while the webhook is on, undeleted and the fact it was judged on stands, as the store does.
func (s *drainStore) disable(reason domain.DisabledReason, stands func() bool) (bool, error) {
	if s.onDisable != nil {
		s.onDisable()
	}
	written := s.hook.Active && s.hook.DeletedAt == nil && stands()
	if written {
		s.hook.Active, s.hook.DisabledReason = false, reason
		s.disabled = append(s.disabled, reason)
	}
	return written, nil
}

func (s *drainStore) RecordFailure(ctx context.Context, _ uuid.UUID, at time.Time, after time.Duration, final bool) error {
	s.note(ctx, "RecordFailure final=%t", final)
	s.failures = append(s.failures, drainFailure{at, after, final})
	return nil
}

func (s *drainStore) ClearFailures(ctx context.Context, _ uuid.UUID) error {
	s.note(ctx, "ClearFailures")
	return nil
}

func (s *drainStore) InsertLog(ctx context.Context, l app.DeliveryLog) error {
	s.note(ctx, "InsertLog %s", s.names[l.OwnerID])
	if s.refuseLog != nil {
		if err := s.refuseLog(l); err != nil {
			return err
		}
	}
	s.logs = append(s.logs, l)
	return nil
}
