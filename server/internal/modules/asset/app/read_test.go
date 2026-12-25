package app

import (
	"context"
	"errors"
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

func (r *accessRecording) CheckCaller(_ context.Context, _ shared.Actor, at time.Time) error {
	if at.Unix() != 11 {
		return errors.New("wrong credential clock")
	}
	return r.step("credential")
}

func (r *accessRecording) FindAsset(_ context.Context, id uuid.UUID) (domain.Asset, error) {
	i := slices.IndexFunc(r.rows, func(a domain.Asset) bool { return a.ID == id })
	return r.rows[i], r.step("asset")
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

func (c *contentRead) SignRead(_ context.Context, g domain.ReadGrant) (domain.SignedRequest, error) {
	c.grants = append(c.grants, g)
	return domain.SignedRequest{Method: g.Method, URL: "signed", ExpiresAt: g.ExpiresAt}, c.record.step("sign")
}

func (c *contentRead) execute(ctx context.Context) (domain.SignedRequest, error) {
	u := NewResolveContent(ResolveContentDeps{Rows: c.record, Hosts: c.record, Caller: c.record, Signer: c, ReadTx: c.record,
		Clock: accessClock{c.record, "credential-clock", 11}, RuntimeNow: func() time.Time { return c.now }})
	return u.Execute(shared.WithActor(ctx, c.actor), c.row.ID)
}

// Exercise the expiry in the use case's issued grant, not only its helper.
// Literal boundaries catch <= instead of < and non-UTC rounding.
func TestAssetContentExpiry(t *testing.T) {
	for _, tc := range []struct{ now, expiry string }{
		{"2026-11-03T10:00:00Z", "2026-11-03T11:00:00Z"},
		{"2026-11-03T10:55:00Z", "2026-11-03T11:00:00Z"},
		{"2026-11-03T10:55:00.000000001Z", "2026-11-03T12:00:00Z"},
		{"2026-11-03T18:59:59+08:00", "2026-11-03T12:00:00Z"},
		{"2026-11-03T23:59:59Z", "2026-11-04T01:00:00Z"},
	} {
		t.Run(tc.now, func(t *testing.T) {
			c := newContentRead(t)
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
	steps := []string{"begin", "credential-clock", "credential", "asset", "inspect:" + accessID(9).String(), "sign", "end"}
	c := newContentRead(t)
	if got, err := c.execute(t.Context()); err != nil || got.URL != "signed" || !slices.Equal(c.record.log, steps) {
		t.Fatalf("content = %+v, %v, steps %q; want it signed by %q", got, err, c.record.log, steps)
	}
	for i, failing := range steps {
		if failing == "credential-clock" || failing == "end" {
			continue // these do not fail
		}
		t.Run(failing, func(t *testing.T) {
			c := newContentRead(t)
			c.record.fail = failing
			got, err := c.execute(t.Context())
			want := steps[:i+1]
			if failing != "begin" {
				want = append(slices.Clone(want), "end")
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
