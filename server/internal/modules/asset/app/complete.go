package app

import (
	"context"
	"slices"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/asset/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

type CompleteDeps struct {
	Publication      AttachmentPublication
	Rows             AssetReader
	Writer           MetadataWriter
	Access           *Access
	Storage          SealingDeps
	Objects          ObjectDeleter
	SizeLimit        int64
	OperationTimeout time.Duration
	RuntimeNow       func() time.Time
}
type Complete struct{ d CompleteDeps }

func NewComplete(d CompleteDeps) *Complete { return &Complete{d: d} }

func (u *Complete) Execute(ctx context.Context, id uuid.UUID) (domain.Asset, error) {
	actor, err := shared.RequireActor(ctx)
	if err != nil {
		return domain.Asset{}, err
	}
	before, err := accessibleAsset(ctx, u.d.Rows, actor, id, PrepareAsset)
	if err != nil {
		return domain.Asset{}, err
	}
	if !canConfirmUpload(ctx, actor, before) {
		return domain.Asset{}, domain.ErrAssetScopeChanged
	}
	budget := u.d.OperationTimeout // of all that this confirmation asks of the storage
	var reserved domain.Asset
	var candidate domain.Candidate
	for reclaimed := []domain.ObjectKey(nil); ; {
		var expired []domain.ObjectKey
		reserved, candidate, expired, err = u.reserve(ctx, actor, before, reclaimed)
		if err != nil {
			return domain.Asset{}, err
		}
		if len(expired) == 0 {
			break
		}
		started := time.Now()
		if err := u.reclaim(ctx, budget, expired); err != nil {
			return domain.Asset{}, err
		}
		budget -= time.Since(started)
		reclaimed = expired
	}
	if reserved.Published() {
		return reserved, nil
	}
	var verified verifiedObject
	var externalErr error
	if !u.d.RuntimeNow().Before(candidate.LeaseUntil) {
		externalErr = domain.ErrAssetScopeChanged
	} else {
		external, cancel := context.WithTimeout(ctx, budget)
		source := *reserved.Metadata.Staging
		source.Size, source.ContentType = reserved.Size, reserved.ContentType
		verified, externalErr = sealContent(external, u.d.Storage, source, candidate.Key, reserved.Purpose.ImageRequired(), u.d.SizeLimit)
		cancel()
		externalErr = publicationError(ctx, externalErr)
	}
	return u.finish(ctx, actor, reserved, candidate, verified, externalErr)
}

// reserve keeps a candidate for this confirmation and answers the asset with
// it; or the asset alone, when it is already published. When every slot is a
// failed attempt's, it answers the expired ones instead, those past their safe
// moment, for the caller to have their objects deleted and to come back with
// as reclaimed: the slots do not wait for the hourly cleanup, which would
// refuse the file for as long, however well the storage is. None expired is
// asset.busy until the first will be.
func (u *Complete) reserve(ctx context.Context, actor shared.Actor, before domain.Asset, reclaimed []domain.ObjectKey) (
	reserved domain.Asset, candidate domain.Candidate, expired []domain.ObjectKey, err error) {
	request := HostRequest{Scope: before.Placement.Scope, Intent: PrepareAsset}
	err = u.d.Access.Within(ctx, actor, []HostRequest{request}, []AssetAccessRequest{{ID: before.ID, Host: request}}, func(ctx context.Context, held AccessHeld) error {
		row := held.Assets[before.ID]
		if !canConfirmUpload(ctx, actor, row) {
			return domain.ErrAssetScopeChanged
		}
		if err := completionPlacement(before, row, held.Hosts[0]); err != nil {
			return err
		}
		if row.Published() {
			var err error
			reserved, err = u.d.Publication.Bind(ctx, row, actor.UserID, held.At)
			return finishedFile(ctx, reserved, err)
		}
		if row.Metadata.Staging == nil || row.Metadata.Staging.Phase != domain.ObjectActive {
			return domain.ErrAssetObjectMissing
		}
		if row.Size > u.d.SizeLimit {
			return domain.ErrAssetTooLarge
		}
		for _, key := range reclaimed {
			row.Metadata.RemoveReclaimed(key)
		}
		now := u.d.RuntimeNow()
		var err error
		if len(row.Metadata.Candidates) < domain.MaxCandidates {
			candidate, err = row.ReserveCandidate(now)
		} else if expired = row.Metadata.ClaimAttempts(now); len(expired) == 0 {
			err = domain.AssetBusy(firstSafe(row.Metadata.Candidates).Sub(now))
		}
		if err != nil {
			return err
		}
		reserved, err = u.d.Writer.SaveAsset(ctx, row)
		return err
	})
	return reserved, candidate, expired, err
}

// reclaim deletes the objects of failed attempts, within budget. The storage
// failing at it leaves them recorded, for the next confirmation or the
// cleanup.
func (u *Complete) reclaim(ctx context.Context, budget time.Duration, keys []domain.ObjectKey) error {
	external, cancel := context.WithTimeout(ctx, budget)
	defer cancel()
	for _, key := range keys {
		if err := u.d.Objects.Delete(external, key); err != nil {
			return publicationError(ctx, err)
		}
	}
	return nil
}

// firstSafe is the earliest safe moment of candidates, of which there is one.
func firstSafe(candidates []domain.Candidate) time.Time {
	return slices.MinFunc(candidates, func(a, b domain.Candidate) int { return a.SafeAfter.Compare(b.SafeAfter) }).SafeAfter
}

// A reservation's revision is not a publication precondition: other attempts
// can append candidates meanwhile. Apply only this candidate to the locked row.
func (u *Complete) finish(ctx context.Context, actor shared.Actor, before domain.Asset, candidate domain.Candidate, verified verifiedObject, externalErr error) (domain.Asset, error) {
	var result domain.Asset
	request := HostRequest{Scope: before.Placement.Scope, Intent: PrepareAsset}
	err := u.d.Access.Within(ctx, actor, []HostRequest{request}, []AssetAccessRequest{{ID: before.ID, Host: request}}, func(ctx context.Context, held AccessHeld) error {
		row := held.Assets[before.ID]
		if !canConfirmUpload(ctx, actor, row) {
			return domain.ErrAssetScopeChanged
		}
		if err := completionPlacement(before, row, held.Hosts[0]); err != nil {
			return err
		}
		if row.Published() {
			var err error
			result, err = u.d.Publication.Bind(ctx, row, actor.UserID, held.At)
			return finishedFile(ctx, result, err)
		}
		if externalErr != nil {
			return externalErr
		}
		if err := row.PublishCandidate(candidate, verified.info.ETag, verified.proof, u.d.RuntimeNow(), held.At, actor.UserID); err != nil {
			return err
		}
		var err error
		result, err = u.d.Writer.SaveAsset(ctx, row)
		if err != nil {
			return err
		}
		result, err = u.d.Publication.Bind(ctx, result, actor.UserID, held.At)
		return finishedFile(ctx, result, err)
	})
	if err != nil {
		return domain.Asset{}, err
	}
	return result, nil
}

// An approval reserves a single upload for its original grant. Even the
// same account using REST cannot publish that reservation. Access.Within
// additionally checks the exact target, browser session and live lease.
// A previously completed file can still answer an ordinary idempotent retry.
func canConfirmUpload(ctx context.Context, actor shared.Actor, row domain.Asset) bool {
	if row.Published() && (!row.IsOrdinaryAttachment() || row.BoundAt != nil) {
		return true
	}
	var grant uuid.UUID
	if row.Metadata.Staging != nil {
		grant = row.Metadata.Staging.HandoffGrant
	}
	if grant != actor.GrantID {
		return false
	}
	if grant == uuid.Nil() {
		return true
	}
	guard, ok := guardFor(ctx)
	return ok && guard.Check != nil && guard.Finish != nil
}
