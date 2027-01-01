package app

import (
	"context"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/asset/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// FileFacts is safe to pass across the application boundary. Object addresses,
// candidate keys and proof bytes never leave this module.
type FileFacts struct {
	ID, Applicant     uuid.UUID
	Host              Host
	Purpose           domain.Purpose
	Name, ContentType string
	Size, Revision    int64
	Uploaded, Bound   bool
}

func fileFacts(a domain.Asset) FileFacts {
	return FileFacts{ID: a.ID, Applicant: a.Placement.UserID, Host: hostOf(a.Placement), Purpose: a.Purpose, Name: a.Name, ContentType: a.ContentType,
		Size: a.Size, Revision: a.StorageRevision, Uploaded: a.Published(), Bound: a.BoundAt != nil}
}

type FileGuard struct {
	Check   func(context.Context, []Host, map[uuid.UUID]FileFacts) error
	Reserve func(context.Context, FileFacts, uuid.UUID, time.Time) error
	Finish  func(context.Context, FileFacts) error
}
type fileGuardKey struct{}

func WithFileGuard(ctx context.Context, g FileGuard) context.Context {
	return context.WithValue(ctx, fileGuardKey{}, g)
}
func guardFor(ctx context.Context) (FileGuard, bool) {
	g, ok := ctx.Value(fileGuardKey{}).(FileGuard)
	return g, ok
}

func (h AccessHeld) protectFiles(ctx context.Context) error {
	g, ok := guardFor(ctx)
	if !ok || g.Check == nil || g.Finish == nil {
		return shared.Unauthenticated()
	}
	rows := map[uuid.UUID]FileFacts{}
	for id, row := range h.Assets {
		rows[id] = fileFacts(row)
	}
	return g.Check(ctx, h.Hosts, rows)
}
func reservedFile(ctx context.Context, a domain.Asset, id uuid.UUID, until time.Time, err error) error {
	g, ok := guardFor(ctx)
	if err != nil || !ok {
		return err
	}
	if g.Reserve == nil || id == uuid.Nil() {
		return domain.ErrAssetScopeChanged
	}
	return g.Reserve(ctx, fileFacts(a), id, until)
}
func finishedFile(ctx context.Context, a domain.Asset, err error) error {
	g, ok := guardFor(ctx)
	if err != nil || !ok {
		return err
	}
	return g.Finish(ctx, fileFacts(a))
}

func (u *Get) File(ctx context.Context, id uuid.UUID) (FileFacts, error) {
	actor, err := shared.RequireActor(ctx)
	if err != nil {
		return FileFacts{}, err
	}
	a, err := readableAsset(ctx, u.d.Rows, u.d.Hosts, actor, id)
	if err != nil {
		return FileFacts{}, err
	}
	return fileFacts(a), nil
}

func (u *Get) InspectHost(ctx context.Context, req HostRequest) (Host, error) {
	actor, err := shared.RequireActor(ctx)
	if err != nil {
		return Host{}, err
	}
	return u.d.Hosts.Inspect(ctx, actor, req)
}

// Open signs only inside the same protected transaction as its receipt.
// The caller receives the URL only after the transaction commits.
func (u *ResolveContent) Open(ctx context.Context, id uuid.UUID, access *Access) (domain.SignedRequest, error) {
	actor, err := shared.RequireActor(ctx)
	if err != nil || actor.GrantID == uuid.Nil() {
		return domain.SignedRequest{}, shared.Unauthenticated()
	}
	before, err := accessibleAsset(ctx, u.d.Rows, actor, id, ReadAsset)
	if err != nil {
		return domain.SignedRequest{}, err
	}
	req := HostRequest{Scope: before.Placement.Scope, Intent: ReadAsset}
	var signed domain.SignedRequest
	err = access.Within(ctx, actor, []HostRequest{req}, []AssetAccessRequest{{ID: id, Host: req}}, func(ctx context.Context, h AccessHeld) error {
		row := h.Assets[id]
		if !row.Published() {
			return domain.ErrAssetNotUploaded
		}
		signed, err = u.sign(ctx, actor, row)
		return finishedFile(ctx, row, err)
	})
	if err != nil {
		return domain.SignedRequest{}, err
	}
	return signed, nil
}
