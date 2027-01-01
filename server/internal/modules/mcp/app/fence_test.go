package app

import (
	"context"
	"errors"
	"reflect"
	"slices"
	"sync"
	"testing"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/shared"
)

func guardedStep() StepFence {
	return StepFence{
		Caller:     Qualification{WorkspaceID: uuid.NewV7(), UserID: uuid.NewV7()},
		BrowserKey: "browser-digest", BrowserEpoch: 3,
		GrantID: uuid.NewV7(), GrantVersion: 5, OperationID: uuid.NewV7(), LeaseEpoch: 7, Step: 1,
	}
}

// The fixture represents a workspace admin joined to the project as an
// ordinary member. The deletion is of another author's issue. The native
// role decision happens on every fresh read, never in the MCP adapter.
type committed struct {
	workspaceRole                          shared.Role
	projectRole                            shared.Role
	left, revoked, receipt                 bool
	browser, grant, lease, membershipEpoch int64
}

type txDouble struct {
	step                                       StepFence
	current                                    committed
	membership, browser, grant, lease, receipt sync.RWMutex
	release                                    []func()
	order                                      []string
	people                                     []Qualification
	// The two mutations stand in for a broken implementation of the port.
	omitRow, staleSnapshot bool
	preflight              committed
}

func newWrite() *txDouble {
	step := guardedStep()
	s := committed{workspaceRole: shared.RoleAdmin, projectRole: shared.RoleMember, browser: step.BrowserEpoch, grant: step.GrantVersion, lease: step.LeaseEpoch, membershipEpoch: 1}
	return &txDouble{step: step, current: s, preflight: s}
}

func (w *txDouble) hold(lock *sync.RWMutex, key string, exclusive bool) {
	w.order = append(w.order, key)
	if exclusive {
		lock.Lock()
		w.release = append(w.release, lock.Unlock)
	} else {
		lock.RLock()
		w.release = append(w.release, lock.RUnlock)
	}
}

func (w *txDouble) end() {
	for _, unlock := range slices.Backward(w.release) {
		unlock()
	}
	w.release = nil
}

func (w *txDouble) ProtectQualification(_ context.Context, q Qualification) error {
	w.people = append(w.people, q)
	if q.UserID == w.step.Caller.UserID && q.WorkspaceID == w.step.Caller.WorkspaceID && !w.omitRow {
		w.hold(&w.membership, "qualification", q.Exclusive)
	}
	return nil
}

func (w *txDouble) ProtectBrowser(_ context.Context, key string) error {
	if key != w.step.BrowserKey {
		return errors.New("wrong browser")
	}
	w.hold(&w.browser, "browser", false)
	return nil
}

func (w *txDouble) ProtectGrant(_ context.Context, id uuid.UUID) error {
	if id != w.step.GrantID {
		return errors.New("wrong grant")
	}
	w.hold(&w.grant, "grant", false)
	return nil
}

func (w *txDouble) ProtectLease(_ context.Context, id uuid.UUID) error {
	if id != w.step.OperationID {
		return errors.New("wrong operation")
	}
	w.hold(&w.lease, "lease", false)
	return nil
}

func (w *txDouble) ProtectReceipt(_ context.Context, id uuid.UUID, step int) error {
	if id != w.step.OperationID || step != w.step.Step {
		return errors.New("wrong receipt")
	}
	w.hold(&w.receipt, "receipt", true)
	return nil
}

func (w *txDouble) RecheckCurrent(_ context.Context, f StepFence) error {
	w.order = append(w.order, "recheck")
	s := w.current
	if w.staleSnapshot {
		s = w.preflight
	}
	if s.workspaceRole != shared.RoleAdmin && s.projectRole != shared.RoleAdmin || s.left || s.membershipEpoch != 1 || s.revoked || s.receipt || s.browser != f.BrowserEpoch || s.grant != f.GrantVersion || s.lease != f.LeaseEpoch {
		return shared.Forbidden()
	}
	return nil
}

func TestFenceOrder(t *testing.T) {
	w := newWrite()
	defer w.end()
	first := Qualification{WorkspaceID: uuid.UUID{1}, UserID: uuid.UUID{2}}
	second := Qualification{WorkspaceID: first.WorkspaceID, UserID: uuid.UUID{3}}
	third := Qualification{WorkspaceID: uuid.UUID{2}, UserID: first.UserID}
	writer := second
	writer.Exclusive = true
	// A duplicated role-change target is taken once at the strongest mode.
	w.step.Caller = first
	w.step.Dependencies = []Qualification{third, second, writer, first, second}
	if err := w.step.Protect(asCaller(t, w), w); err != nil {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(w.people, []Qualification{first, writer, third}) {
		t.Fatalf("qualification row order %v", w.people)
	}
	if !slices.Equal(w.order, []string{"qualification", "browser", "grant", "lease", "receipt", "recheck"}) {
		t.Fatal(w.order)
	}
}

func TestFenceOptionalBrowserAndFailure(t *testing.T) {
	w := newWrite()
	defer w.end()
	w.step.BrowserKey = ""
	if err := w.step.Protect(asCaller(t, w), w); err == nil || len(w.order) > 0 {
		t.Fatal("missing approval binding accepted")
	}
	w.step.BrowserEpoch = 0
	w.current.browser = 0
	if err := w.step.Protect(asCaller(t, w), w); err != nil {
		t.Fatal(err)
	}
	if !slices.Equal(w.order, []string{"qualification", "grant", "lease", "receipt", "recheck"}) {
		t.Fatal(w.order)
	}
	bad := newWrite()
	defer bad.end()
	f := bad.step
	f.GrantID = uuid.NewV7()
	if err := f.Protect(asCaller(t, bad), bad); err == nil || !slices.Equal(bad.order, []string{"qualification", "browser"}) {
		t.Fatal("continued after failing grant lock")
	}
}

type interference struct {
	name   string
	row    func(*txDouble) *sync.RWMutex
	change func(*committed)
}

func interferences() []interference {
	membership := func(w *txDouble) *sync.RWMutex { return &w.membership }
	grant := func(w *txDouble) *sync.RWMutex { return &w.grant }
	return []interference{
		{"workspace demotion only", membership, func(s *committed) { s.workspaceRole = shared.RoleMember }},
		{"termination", membership, func(s *committed) { s.left = true }},
		{"membership restored under the same ID", membership, func(s *committed) { s.membershipEpoch++ }},
		{"revocation", grant, func(s *committed) { s.revoked = true }},
		{"replacement", grant, func(s *committed) { s.grant++ }},
		{"account switch", func(w *txDouble) *sync.RWMutex { return &w.browser }, func(s *committed) { s.browser++ }},
		{"late executor", func(w *txDouble) *sync.RWMutex { return &w.lease }, func(s *committed) { s.lease++ }},
		{"same step", func(w *txDouble) *sync.RWMutex { return &w.receipt }, func(s *committed) { s.receipt = true }},
	}
}

// Pause after all native locks. In the second schedule, wait until the
// successful recheck, but do not let the simulated transaction commit yet.
// TryLock proves exclusion without depending on timing or sleeps.
func interleave(t *testing.T, w *txDouble, c interference, businessFirst bool) bool {
	t.Helper()
	pause, resume := make(chan struct{}), make(chan struct{})
	done := make(chan error, 1)
	var writes, events, receipts int
	ctx := asCaller(t, w)
	go func() {
		var err error
		if businessFirst {
			err = w.step.Protect(ctx, w)
		}
		close(pause)
		<-resume
		if !businessFirst {
			err = w.step.Protect(ctx, w)
		}
		if err == nil {
			writes++
			events++
			receipts++
			w.current.receipt = true
		}
		w.end()
		done <- err
	}()
	<-pause
	lock := c.row(w)
	won := lock.TryLock()
	if won {
		c.change(&w.current)
		lock.Unlock()
	}
	close(resume)
	err := <-done
	if !won {
		lock.Lock()
		c.change(&w.current)
		lock.Unlock()
	}
	if businessFirst {
		return !won && err == nil && writes == 1 && events == 1 && receipts == 1
	}
	return won && errors.Is(err, shared.Forbidden()) && writes == 0 && events == 0 && receipts == 0
}

func TestFenceCommitOrder(t *testing.T) {
	for _, c := range interferences() {
		t.Run(c.name, func(t *testing.T) {
			if !interleave(t, newWrite(), c, false) {
				t.Error("invalidated step committed")
			}
			if !interleave(t, newWrite(), c, true) {
				t.Error("invalidation overtook protected commit")
			}
		})
	}
}

func TestFenceMutationControls(t *testing.T) {
	w := newWrite()
	w.omitRow = true
	if interleave(t, w, interferences()[0], true) {
		t.Fatal("lost protection was undetected")
	}
	w = newWrite()
	w.staleSnapshot = true
	if interleave(t, w, interferences()[0], false) {
		t.Fatal("cached role was undetected")
	}
}

func TestFenceAssetCopy(t *testing.T) {
	for _, c := range interferences() {
		t.Run(c.name, func(t *testing.T) {
			w := newWrite()
			if err := w.step.Protect(asCaller(t, w), w); err != nil {
				t.Fatal(err)
			}
			w.end() // reservation commits before the storage call
			for _, row := range []*sync.RWMutex{&w.membership, &w.browser, &w.grant, &w.lease, &w.receipt} {
				if !row.TryLock() {
					t.Fatal("held a lock during external I/O")
				}
				row.Unlock()
			}
			c.change(&w.current)
			defer w.end()
			if err := w.step.Protect(asCaller(t, w), w); !errors.Is(err, shared.Forbidden()) {
				t.Fatal("published after loss of authority")
			}
		})
	}
}

func asCaller(t *testing.T, w *txDouble) context.Context {
	t.Helper()
	return shared.WithActor(t.Context(), shared.Actor{UserID: w.step.Caller.UserID, SessionID: uuid.NewV7()})
}

// The subscriber decisions use the same event and explicitly chosen subjects.
// Neither a recipient nor the webhook owner may reuse a command authorization.
func TestFenceCommandSubject(t *testing.T) {
	w := newWrite()
	defer w.end()
	actor := w.step.Caller.UserID
	event := shared.Event{ID: uuid.NewV7(), Type: "issue.updated", WorkspaceID: w.step.Caller.WorkspaceID, ProjectID: uuid.NewV7(), ActorID: &actor}
	if err := w.step.Protect(t.Context(), w); err == nil {
		t.Fatal("anonymous command")
	}
	for _, subject := range []string{"recipient", "webhook owner"} {
		ctx := shared.WithActor(t.Context(), shared.Actor{UserID: uuid.NewV7()})
		if err := w.step.Protect(ctx, w); err == nil {
			t.Fatalf("%s inherited command permission", subject)
		}
	}
	if len(w.order) > 0 {
		t.Fatal("wrong subject reached the transaction guard")
	}
	ctx := asCaller(t, w)
	if err := w.step.Protect(ctx, w); err != nil {
		t.Fatal(err)
	}
	a, err := shared.RequireActor(ctx)
	if err != nil || a.UserID != *event.ActorID || a.SessionID == uuid.Nil() {
		t.Fatal("command changed publisher identity")
	}
}
