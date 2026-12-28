package app

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/asset/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
	"github.com/open-nerve/NerveProject/server/internal/shared/sharedtest"
)

// accessRecording is the ports of an access. Each call is a step, noted as
// sharedtest.Note does, and the one called fail fails with failure. inTx and
// inGate are whether a transaction is open and the gate held, whatever the
// context of a call: what may not go on meanwhile asks them, and what must be
// in the transaction asks its context.
type accessRecording struct {
	log          []string
	tx           sharedtest.Tx
	ended        []error // how each transaction ended, in order
	hosts        map[uuid.UUID]Host
	rows         []domain.Asset
	fail         string
	failure      error
	inTx, inGate bool
}

func (r *accessRecording) step(ctx context.Context, call string) error {
	sharedtest.Note(ctx, &r.log, "%s", call)
	return r.failed(call)
}

// failed is step's failure, for a call already noted.
func (r *accessRecording) failed(call string) error {
	if call == r.fail {
		return r.failure
	}
	return nil
}
func (r *accessRecording) Inspect(ctx context.Context, _ shared.Actor, q HostRequest) (Host, error) {
	return r.hosts[q.Scope.ID], r.step(ctx, "Inspect "+q.Scope.ID.String())
}
func (r *accessRecording) Check(ctx context.Context, _ shared.Actor, q HostRequest, h Host) error {
	if h != r.hosts[q.Scope.ID] {
		return errors.New("wrong host")
	}
	return r.step(ctx, "Check "+q.Scope.ID.String())
}
func (r *accessRecording) Enter(ctx context.Context, ids ...uuid.UUID) (func(), error) {
	if r.inTx {
		return nil, errors.New("gate entered in transaction")
	}
	if err := r.step(ctx, fmt.Sprint("Enter ", ids)); err != nil {
		return nil, err
	}
	r.inGate = true
	return func() { r.inGate = false; r.log = append(r.log, "Leave") }, nil
}

// WithinTx is sharedtest.Tx's, which besides may fail to begin, and which
// ends, noted, when a panic goes through it too.
func (r *accessRecording) WithinTx(ctx context.Context, fn func(context.Context) error) error {
	if err := r.failed("Begin"); err != nil {
		r.log = append(r.log, "Begin")
		return err
	}
	r.inTx = true
	defer func() { r.inTx = false; r.log = append(r.log, "End") }()
	err := r.tx.WithinTx(ctx, fn)
	r.ended = append(r.ended, err)
	return err
}
func (r *accessRecording) LockCaller(ctx context.Context, _ shared.Actor, at time.Time) error {
	if at.Unix() != 11 {
		return errors.New("wrong credential clock")
	}
	return r.step(ctx, "LockCaller")
}
func (r *accessRecording) LockAssets(ctx context.Context, ids []uuid.UUID) ([]domain.Asset, error) {
	return r.rows, r.step(ctx, fmt.Sprint("LockAssets ", ids))
}

// accessParents is the locks of one kind of parents, named for the log.
type accessParents struct {
	r    *accessRecording
	name string
}

func (p accessParents) LockMany(ctx context.Context, ids []uuid.UUID) ([]uuid.UUID, error) {
	return ids, p.r.step(ctx, fmt.Sprint(p.name, ".LockMany ", ids))
}
func (p accessParents) ShareMany(ctx context.Context, ids []uuid.UUID) ([]uuid.UUID, error) {
	return ids, p.r.step(ctx, fmt.Sprint(p.name, ".ShareMany ", ids))
}

// accessClock is one of an access's two clocks, named for the log.
type accessClock struct {
	r    *accessRecording
	name string
	at   int64
}

func (c accessClock) Now() time.Time {
	c.r.log = append(c.r.log, c.name+".Now")
	return time.Unix(c.at, 0)
}
func accessID(i byte) uuid.UUID { var id uuid.UUID; id[15] = i; return id }
func accessFixture() (*Access, *accessRecording, shared.Actor, []HostRequest, []AssetAccessRequest) {
	r := &accessRecording{hosts: map[uuid.UUID]Host{}, failure: errors.New("injected dependency failure")}
	r.tx.Log = &r.log
	actor := shared.Actor{UserID: accessID(20)}
	requests := []HostRequest{{Scope: domain.Scope{Kind: domain.ScopeDraft, ID: accessID(9)}, Intent: ReadAsset}, {Scope: domain.Scope{Kind: domain.ScopeDraft, ID: accessID(2)}, Intent: PrepareAsset}}
	r.hosts[accessID(9)] = Host{Scope: requests[0].Scope, WorkspaceID: accessID(8), ProjectID: accessID(6), DraftID: accessID(9)}
	r.hosts[accessID(2)] = Host{Scope: requests[1].Scope, WorkspaceID: accessID(1), ProjectID: accessID(3), DraftID: accessID(2)}
	ids := []AssetAccessRequest{{ID: accessID(12), Host: requests[1]}, {ID: accessID(10), Host: requests[0]}, {ID: accessID(12), Host: requests[1]}}
	for n, id := range []uuid.UUID{accessID(10), accessID(12)} {
		h := r.hosts[requests[n].Scope.ID]
		r.rows = append(r.rows, domain.Asset{ID: id, Purpose: domain.DraftIssueAttachment, Placement: domain.Placement{UserID: actor.UserID, Scope: h.Scope, WorkspaceID: h.WorkspaceID, ProjectID: h.ProjectID, DraftID: h.DraftID}})
	}
	a := NewAccess(AccessDeps{Hosts: r, Workspaces: accessParents{r, "Workspaces"}, Projects: accessParents{r, "Projects"}, Drafts: accessParents{r, "Drafts"}, Assets: r, Caller: r, Gate: r, Tx: r, CredentialClock: accessClock{r, "CredentialClock", 11}, Clock: accessClock{r, "Clock", 29}})
	return a, r, actor, requests, ids
}

func TestAssetAccessOrdering(t *testing.T) {
	a, r, actor, requests, ids := accessFixture()
	err := a.Within(t.Context(), actor, requests, ids, func(ctx context.Context, h AccessHeld) error {
		if !r.inTx || !r.inGate || h.At.Unix() != 29 || len(h.Assets) != 2 || len(h.Hosts) != 2 {
			t.Fatalf("wrong held state %+v", h)
		}
		return r.step(ctx, "write")
	})
	pair := func(name string, a, b byte) string {
		return fmt.Sprint(name, " ", []uuid.UUID{accessID(a), accessID(b)})
	}
	want := []string{"Inspect " + accessID(9).String() + sharedtest.OutsideTx, "Inspect " + accessID(2).String() + sharedtest.OutsideTx, pair("Enter", 3, 6) + sharedtest.OutsideTx,
		"Begin", "CredentialClock.Now", "LockCaller", pair("Workspaces.ShareMany", 1, 8), pair("Projects.LockMany", 3, 6), pair("Drafts.LockMany", 2, 9),
		"Check " + accessID(9).String(), "Check " + accessID(2).String(), pair("LockAssets", 10, 12), "Clock.Now", "write", "End", "Leave"}
	if err != nil || !slices.Equal(r.log, want) || r.inTx || r.inGate {
		t.Fatalf("Within=%v\ngot %q\nwant %q", err, r.log, want)
	}
}

func TestAssetAccessStopsAndReleases(t *testing.T) {
	for _, failure := range []string{"Inspect " + accessID(9).String(), "Inspect " + accessID(2).String(), fmt.Sprint("Enter ", []uuid.UUID{accessID(3), accessID(6)}), "Begin", "LockCaller",
		fmt.Sprint("Workspaces.ShareMany ", []uuid.UUID{accessID(1), accessID(8)}), fmt.Sprint("Projects.LockMany ", []uuid.UUID{accessID(3), accessID(6)}), fmt.Sprint("Drafts.LockMany ", []uuid.UUID{accessID(2), accessID(9)}),
		"Check " + accessID(9).String(), "Check " + accessID(2).String(), fmt.Sprint("LockAssets ", []uuid.UUID{accessID(10), accessID(12)}), "write"} {
		t.Run(failure, func(t *testing.T) {
			a, r, actor, q, ids := accessFixture()
			r.fail = failure
			err := a.Within(t.Context(), actor, q, ids, func(ctx context.Context, _ AccessHeld) error { return r.step(ctx, "write") })
			if !errors.Is(err, r.failure) || r.inTx || r.inGate {
				t.Fatalf("failure leaked resources: %v %q", err, r.log)
			}
			at := slices.IndexFunc(r.log, func(call string) bool { return strings.TrimSuffix(call, sharedtest.OutsideTx) == failure })
			for _, later := range r.log[at+1:] {
				if later != "End" && later != "Leave" {
					t.Fatalf("continued after failure: %q", r.log)
				}
			}
		})
	}
	a, r, actor, q, ids := accessFixture()
	func() {
		defer func() {
			if recover() != "test panic" {
				t.Fatal("panic lost")
			}
		}()
		_ = a.Within(t.Context(), actor, q, ids, func(context.Context, AccessHeld) error { panic("test panic") })
	}()
	if r.inTx || r.inGate || !slices.Equal(r.log[len(r.log)-2:], []string{"End", "Leave"}) {
		t.Fatalf("panic leaked resources %q", r.log)
	}
}

func TestAssetAccessRechecksPrivateRows(t *testing.T) {
	for _, kind := range []string{"other applicant", "deleted", "missing", "duplicate"} {
		t.Run(kind, func(t *testing.T) {
			a, r, actor, q, ids := accessFixture()
			switch kind {
			case "other applicant":
				r.rows[0].Placement.UserID = accessID(99)
			case "deleted":
				at := time.Unix(1, 0)
				r.rows[0].DeletedAt = &at
			case "missing":
				r.rows = nil
			case "duplicate":
				r.rows[1] = r.rows[0]
			}
			called := false
			err := a.Within(t.Context(), actor, q, ids, func(context.Context, AccessHeld) error { called = true; return nil })
			if !errors.Is(err, domain.ErrAssetNotFound) || called || r.inTx || r.inGate {
				t.Fatalf("private row leaked: %v %q", err, r.log)
			}
		})
	}
}

func TestAssetAccessDeduplicatesParentsWithoutChangingRefusalOrder(t *testing.T) {
	a, r, actor, q, ids := accessFixture()
	h := r.hosts[accessID(2)]
	h.WorkspaceID = accessID(8)
	h.ProjectID = accessID(6)
	r.hosts[accessID(2)] = h
	r.rows[1].Placement.WorkspaceID, r.rows[1].Placement.ProjectID = h.WorkspaceID, h.ProjectID
	slices.Reverse(q)
	if err := a.Within(t.Context(), actor, q, ids, func(context.Context, AccessHeld) error { return nil }); err != nil {
		t.Fatal(err)
	}
	if r.log[0] != "Inspect "+accessID(2).String()+sharedtest.OutsideTx || r.log[1] != "Inspect "+accessID(9).String()+sharedtest.OutsideTx {
		t.Fatalf("semantic order changed %q", r.log)
	}
	for _, want := range []string{fmt.Sprint("Enter ", []uuid.UUID{accessID(6)}, sharedtest.OutsideTx), fmt.Sprint("Workspaces.ShareMany ", []uuid.UUID{accessID(8)}), fmt.Sprint("Projects.LockMany ", []uuid.UUID{accessID(6)})} {
		if !slices.Contains(r.log, want) {
			t.Fatalf("parent not deduplicated: %s in %q", want, r.log)
		}
	}
}

func TestAssetAccessCancellationBeforeResources(t *testing.T) {
	a, r, actor, q, ids := accessFixture()
	ctx, cancel := context.WithCancel(t.Context())
	cancel()
	if err := a.Within(ctx, actor, q, ids, func(context.Context, AccessHeld) error { return nil }); !errors.Is(err, context.Canceled) || len(r.log) != 0 {
		t.Fatalf("canceled request used resources: %v %q", err, r.log)
	}
}
