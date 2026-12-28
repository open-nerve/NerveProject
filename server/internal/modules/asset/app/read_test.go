package app

import (
	"context"
	"encoding/binary"
	"errors"
	"fmt"
	"slices"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/asset/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

type readSignFunc func(context.Context, domain.ReadGrant) (domain.SignedRequest, error)

func (f readSignFunc) SignRead(ctx context.Context, g domain.ReadGrant) (domain.SignedRequest, error) {
	return f(ctx, g)
}

func (r *accessRecording) CheckCaller(ctx context.Context, _ shared.Actor, at time.Time) error {
	if at.Unix() != 11 {
		return errors.New("wrong credential clock")
	}
	return r.step(ctx, "CheckCaller")
}

func (r *accessRecording) FindAsset(ctx context.Context, id uuid.UUID) (domain.Asset, error) {
	i := slices.IndexFunc(r.rows, func(a domain.Asset) bool { return a.ID == id })
	return r.rows[i], r.step(ctx, "FindAsset")
}

// contentRead is a read of the content of row, an uploaded attachment of its
// caller's draft, over ports that log their calls and a signer that keeps
// the grants it signs.
type contentRead struct {
	record *accessRecording
	actor  shared.Actor
	row    *domain.Asset
	now    time.Time
	grants []domain.ReadGrant
}

func newContentRead(t *testing.T) *contentRead {
	t.Helper()
	_, record, actor, requests, _ := accessFixture()
	h := record.hosts[requests[0].Scope.ID]
	key, err := domain.NewObjectKey('o', accessID(10), accessID(31))
	if err != nil {
		t.Fatal(err)
	}
	record.rows = []domain.Asset{{ID: accessID(10), Purpose: domain.DraftIssueAttachment, Name: "still-a-download.png", ContentType: "image/png", Uploaded: true,
		Placement: domain.Placement{Scope: h.Scope, UserID: actor.UserID, WorkspaceID: h.WorkspaceID, ProjectID: h.ProjectID, DraftID: h.DraftID},
		Metadata:  domain.StorageMetadata{Final: &domain.ObjectRecord{Key: key, Phase: domain.ObjectActive}}}}
	return &contentRead{record: record, actor: actor, row: &record.rows[0], now: time.Unix(29, 0)}
}

func (c *contentRead) SignRead(ctx context.Context, g domain.ReadGrant) (domain.SignedRequest, error) {
	c.grants = append(c.grants, g)
	return domain.SignedRequest{Method: g.Method, URL: "signed", ExpiresAt: g.ExpiresAt}, c.record.step(ctx, "SignRead")
}

func (c *contentRead) execute(ctx context.Context) (domain.SignedRequest, error) {
	u := NewResolveContent(ResolveContentDeps{Rows: c.record, Hosts: c.record, Caller: c.record, Signer: c, ReadTx: c.record,
		Clock: accessClock{c.record, "CredentialClock", 11}, RuntimeNow: func() time.Time { return c.now }})
	return u.Execute(shared.WithActor(ctx, c.actor), c.row.ID)
}

// viewerAt is an account whose URLs expire second seconds past an hour: its
// id's last eight bytes, modulo an hour, are second.
func viewerAt(second uint64) uuid.UUID {
	id := uuid.MustParse("0199a2b4-0000-7000-8000-000000000000")
	low := binary.BigEndian.Uint64(id[8:])
	binary.BigEndian.PutUint64(id[8:], low-low%3600+second)
	return id
}

// Exercise the expiry in the use case's issued grant, not only its helper:
// the next of the moments, an hour apart, that are the caller's own, at least
// five minutes away. Literal boundaries catch <= instead of < and non-UTC
// rounding, on either side of the hour.
func TestAssetContentExpiry(t *testing.T) {
	for _, tc := range []struct {
		second      uint64
		now, expiry string
	}{
		{0, "2026-11-03T10:00:00Z", "2026-11-03T11:00:00Z"},
		{0, "2026-11-03T10:55:00Z", "2026-11-03T11:00:00Z"},
		{0, "2026-11-03T10:55:00.000000001Z", "2026-11-03T12:00:00Z"},
		{0, "2026-11-03T18:59:59+08:00", "2026-11-03T12:00:00Z"},
		{0, "2026-11-03T23:59:59Z", "2026-11-04T01:00:00Z"},
		{1800, "2026-11-03T10:00:00Z", "2026-11-03T10:30:00Z"},
		{1800, "2026-11-03T10:25:00Z", "2026-11-03T10:30:00Z"},
		{1800, "2026-11-03T10:25:00.000000001Z", "2026-11-03T11:30:00Z"},
		{1800, "2026-11-03T10:30:00Z", "2026-11-03T11:30:00Z"},
		{1800, "2026-11-03T23:45:00Z", "2026-11-04T00:30:00Z"},
		{120, "2026-11-03T10:57:00Z", "2026-11-03T11:02:00Z"},
		{120, "2026-11-03T10:57:00.000000001Z", "2026-11-03T12:02:00Z"},
		{3599, "2026-11-03T10:54:59Z", "2026-11-03T10:59:59Z"},
		{3599, "2026-11-03T10:54:59.000000001Z", "2026-11-03T11:59:59Z"},
	} {
		t.Run(fmt.Sprintf("%d %s", tc.second, tc.now), func(t *testing.T) {
			c := newContentRead(t)
			c.actor.UserID = viewerAt(tc.second)
			c.row.Placement.UserID = c.actor.UserID
			var err error
			if c.now, err = time.Parse(time.RFC3339Nano, tc.now); err != nil {
				t.Fatal(err)
			}
			got, err := c.execute(t.Context())
			if err != nil || got.URL != "signed" || got.ExpiresAt.Format(time.RFC3339Nano) != tc.expiry {
				t.Fatalf("content=%+v err=%v want=%s", got, err, tc.expiry)
			}
			g := c.grants[0]
			if g.Key != c.row.Metadata.Final.Key || g.Method != "GET" || g.Inline || g.Name != c.row.Name || g.ContentType != "image/png" {
				t.Fatalf("bad grant: %+v", g)
			}
			if err := domain.ValidateRead(g, c.now); err != nil {
				t.Fatal(err)
			}
		})
	}
}

// The caller's credential, the asset and its host are read, and the asset
// signed, in one transaction, without the gate or a lock; a step that fails
// is the answer, and the last one taken.
func TestAssetContentReadsInOneTransaction(t *testing.T) {
	steps := []string{"Begin", "CredentialClock.Now", "CheckCaller", "FindAsset", "Inspect " + accessID(9).String(), "SignRead", "End"}
	c := newContentRead(t)
	if got, err := c.execute(t.Context()); err != nil || got.URL != "signed" || !slices.Equal(c.record.log, steps) {
		t.Fatalf("content = %+v, %v, steps %q; want it signed by %q", got, err, c.record.log, steps)
	}
	for i, failing := range steps {
		if failing == "CredentialClock.Now" || failing == "End" {
			continue // these do not fail
		}
		t.Run(failing, func(t *testing.T) {
			c := newContentRead(t)
			c.record.fail = failing
			got, err := c.execute(t.Context())
			want := steps[:i+1]
			if failing != "Begin" {
				want = append(slices.Clone(want), "End")
			}
			if !errors.Is(err, c.record.failure) || got.URL != "" || !slices.Equal(c.record.log, want) {
				t.Errorf("content = %+v, %v, steps %q; want the failure after %q", got, err, c.record.log, want)
			}
		})
	}
}

func TestAssetContentRefusesBeforeSigning(t *testing.T) {
	at := time.Unix(1, 0)
	for _, tc := range []struct {
		name   string
		change func(*contentRead)
		want   error
	}{
		{"pending", func(c *contentRead) { c.row.Uploaded = false }, domain.ErrAssetNotUploaded},
		{"no final", func(c *contentRead) { c.row.Metadata.Final = nil }, domain.ErrAssetNotUploaded},
		{"reclaiming", func(c *contentRead) { c.row.Metadata.Final.Phase = domain.ObjectReclaiming }, domain.ErrAssetNotUploaded},
		{"deleted", func(c *contentRead) { c.row.DeletedAt = &at }, domain.ErrAssetNotFound},
		{"another's", func(c *contentRead) { c.actor.UserID = accessID(21) }, domain.ErrAssetNotFound},
		{"on another project than its host", func(c *contentRead) { c.row.Placement.ProjectID = accessID(42) }, domain.ErrAssetScopeChanged},
	} {
		t.Run(tc.name, func(t *testing.T) {
			c := newContentRead(t)
			tc.change(c)
			got, err := c.execute(t.Context())
			if !errors.Is(err, tc.want) || got.URL != "" || len(c.grants) != 0 {
				t.Fatalf("got=%+v err=%v want=%v, signed %d times", got, err, tc.want, len(c.grants))
			}
		})
	}
}
