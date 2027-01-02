package app

import (
	"context"
	"encoding/binary"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/asset/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

type GetDeps struct {
	Rows   AssetReader
	Hosts  HostAccess
	ReadTx shared.TxManager
}
type Get struct{ d GetDeps }

func NewGet(d GetDeps) *Get { return &Get{d: d} }

func (u *Get) Execute(ctx context.Context, id uuid.UUID) (domain.Asset, error) {
	actor, err := shared.RequireActor(ctx)
	if err != nil {
		return domain.Asset{}, err
	}
	var row domain.Asset
	err = u.d.ReadTx.WithinTx(ctx, func(ctx context.Context) error {
		var err error
		row, err = readableAsset(ctx, u.d.Rows, u.d.Hosts, actor, id)
		return err
	})
	if err != nil {
		return domain.Asset{}, err
	}
	return row, nil
}

// ResolveContentDeps supply ResolveContent: Clock, the business clock, times
// the check of the caller's credential, and RuntimeNow the signature.
type ResolveContentDeps struct {
	Rows       AssetReader
	Hosts      HostAccess
	Caller     CallerCheck
	Signer     ReadSigner
	ReadTx     shared.TxManager
	Clock      Clock
	RuntimeNow func() time.Time
}

// ResolveContent signs a read of an uploaded asset's content: GET
// /api/v0/assets/{id}/content.
type ResolveContent struct{ d ResolveContentDeps }

func NewResolveContent(d ResolveContentDeps) *ResolveContent { return &ResolveContent{d: d} }

// Execute checks the caller's credential again and reads the asset as Get
// does, in one read-only snapshot, without a row lock, and signs it.
func (u *ResolveContent) Execute(ctx context.Context, id uuid.UUID) (domain.SignedRequest, error) {
	actor, err := shared.RequireActor(ctx)
	if err != nil {
		return domain.SignedRequest{}, err
	}
	var signed domain.SignedRequest
	err = u.d.ReadTx.WithinTx(ctx, func(ctx context.Context) error {
		if err := u.d.Caller.CheckCaller(ctx, actor, u.d.Clock.Now()); err != nil {
			return err
		}
		row, err := readableAsset(ctx, u.d.Rows, u.d.Hosts, actor, id)
		if err != nil {
			return err
		}
		if !row.Published() {
			return domain.ErrAssetNotUploaded
		}
		signed, err = u.sign(ctx, actor, row)
		return err
	})
	if err != nil {
		return domain.SignedRequest{}, err
	}
	return signed, nil
}

// contentExpiry is when the URLs viewer is shown at now expire: the next of
// the moments, an hour apart, that are his own, at least five minutes away.
// Everything he is shown meanwhile expires with them. Another viewer's moment
// is another second of the hour, by the random bits an id ends in, so that
// not every page reads its URLs again at the same one. It is a whole second,
// as a signature's is.
func contentExpiry(now time.Time, viewer uuid.UUID) time.Time {
	second := binary.BigEndian.Uint64(viewer[8:]) % uint64(time.Hour/time.Second)
	expires := now.UTC().Truncate(time.Hour).Add(time.Duration(second) * time.Second)
	for expires.Sub(now) < 5*time.Minute {
		expires = expires.Add(time.Hour)
	}
	return expires
}

// readableAsset is the asset id once actor may read it: visible to him, and on
// a host whose owner lets him read it, which is the one its row names.
func readableAsset(ctx context.Context, rows AssetReader, hosts HostAccess, actor shared.Actor, id uuid.UUID) (domain.Asset, error) {
	row, err := accessibleAsset(ctx, rows, actor, id, ReadAsset)
	if err != nil {
		return domain.Asset{}, err
	}
	host, err := hosts.Inspect(ctx, actor, HostRequest{Scope: row.Placement.Scope, Intent: ReadAsset})
	if err != nil {
		return domain.Asset{}, err
	}
	if hostOf(row.Placement) != host {
		return domain.Asset{}, domain.ErrAssetScopeChanged
	}
	return row, nil
}

func accessibleAsset(ctx context.Context, rows AssetReader, actor shared.Actor, id uuid.UUID, intent AccessIntent) (domain.Asset, error) {
	row, err := rows.FindAsset(ctx, id)
	if err != nil {
		return domain.Asset{}, err
	}
	if !assetVisibleFor(row, actor, intent) {
		return domain.Asset{}, domain.ErrAssetNotFound
	}
	return row, nil
}

func currentPlacement(before, row domain.Asset, host Host) error {
	boundSame := before.BoundAt == nil && row.BoundAt == nil || before.BoundAt != nil && row.BoundAt != nil && before.BoundAt.Equal(*row.BoundAt)
	if row.Placement != before.Placement || hostOf(row.Placement) != host || row.Purpose != before.Purpose || !boundSame {
		return domain.ErrAssetScopeChanged
	}
	return nil
}

func (u *ResolveContent) sign(ctx context.Context, actor shared.Actor, row domain.Asset) (domain.SignedRequest, error) {
	return u.d.Signer.SignRead(ctx, domain.ReadGrant{Key: row.Metadata.Final.Key, Method: "GET", Name: row.Name, ContentType: row.ContentType,
		Inline: row.Purpose.ImageRequired(), ExpiresAt: contentExpiry(u.d.RuntimeNow(), actor.UserID)})
}
