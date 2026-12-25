package app

import (
	"context"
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
		if !row.Uploaded || row.Metadata.Final == nil || row.Metadata.Final.Phase != domain.ObjectActive {
			return domain.ErrAssetNotUploaded
		}
		signed, err = u.d.Signer.SignRead(ctx, domain.ReadGrant{Key: row.Metadata.Final.Key, Method: "GET", Name: row.Name, ContentType: row.ContentType, Inline: row.Purpose.ImageRequired(), ExpiresAt: contentExpiry(u.d.RuntimeNow())})
		return err
	})
	if err != nil {
		return domain.SignedRequest{}, err
	}
	return signed, nil
}

func contentExpiry(now time.Time) time.Time {
	expires := now.UTC().Truncate(time.Hour).Add(time.Hour)
	if expires.Sub(now) < 5*time.Minute {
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
