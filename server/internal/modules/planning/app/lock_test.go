package app

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/planning/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
	"github.com/open-nerve/NerveProject/server/internal/shared/sharedtest"
)

// portLog is the calls of planning's ports in order, inside or outside the write's transaction.
type portLog struct{ calls []string }

type inTx struct{}

func (l *portLog) log(ctx context.Context, s string) {
	if ctx.Value(inTx{}) == nil {
		s += " outside tx"
	}
	l.calls = append(l.calls, s)
}

// portClock stands at now, each read logged.
type portClock struct {
	*portLog
	now time.Time
}

func (c *portClock) Now() time.Time {
	c.calls = append(c.calls, "Now")
	return c.now
}

// lockWorld is planning's ports as fakes, one for each, which note their calls in one log. busy is the transaction's
// failure, gateFail the write gate's.
type lockWorld struct {
	*portLog
	*portClock
	*projectFacts
	*decisions
	*storedCycles
	*storedModules
	*memberRoles
	*storedLinks
	*pageSettings
	*progressReads
	busy, gateFail error
}

// projectFacts is the project's side of planning's ports: facts by project, and groups the states' by state (M6 P4).
// onLock runs as a lock waits: what commits meanwhile.
type projectFacts struct {
	*portLog
	facts  map[uuid.UUID]ProjectFacts
	onLock func()
	groups map[uuid.UUID]domain.StateGroup
}

func (p *projectFacts) Facts(ctx context.Context, id uuid.UUID) (ProjectFacts, bool, error) {
	p.log(ctx, "Facts")
	f, ok := p.facts[id]
	return f, ok, nil
}

func (p *projectFacts) Lock(ctx context.Context, id uuid.UUID) (ProjectFacts, bool, error) {
	if p.onLock != nil {
		p.onLock()
	}
	p.log(ctx, "Lock")
	f, ok := p.facts[id]
	return f, ok, nil
}

func (p *projectFacts) Share(ctx context.Context, id uuid.UUID) (ProjectFacts, bool, error) {
	if p.onLock != nil {
		p.onLock()
	}
	p.log(ctx, "Share")
	f, ok := p.facts[id]
	return f, ok, nil
}

func (p *projectFacts) StateGroups(ctx context.Context, _ uuid.UUID) (map[uuid.UUID]domain.StateGroup, error) {
	p.log(ctx, "StateGroups")
	return p.groups, nil
}

func (s *storedCycles) GetCycle(ctx context.Context, id uuid.UUID) (domain.Cycle, bool, error) {
	s.log(ctx, "GetCycle")
	c, ok := s.cycles[id]
	return c, ok, nil
}

// decisions is the Authorizer: it answers grant, with refusal, nil for an allowance, and keeps each call's target.
type decisions struct {
	*portLog
	grant   shared.Grant
	refusal error
	targets []shared.Target
}

func (d *decisions) Authorize(ctx context.Context, _ shared.Actor, action shared.Action, t shared.Target) (shared.Grant, error) {
	d.log(ctx, "Authorize "+string(action))
	d.targets = append(d.targets, t)
	return d.grant, d.refusal
}

func (w *lockWorld) Enter(ctx context.Context, projects ...uuid.UUID) (func(), error) {
	w.log(ctx, fmt.Sprint("Enter ", len(projects)))
	if w.gateFail != nil {
		return nil, w.gateFail
	}
	return func() { w.calls = append(w.calls, "Leave") }, nil
}

func (w *lockWorld) WithinTx(ctx context.Context, fn func(context.Context) error) error {
	w.calls = append(w.calls, "Begin")
	if w.busy != nil {
		return w.busy
	}
	err := fn(context.WithValue(ctx, inTx{}, true))
	w.calls = append(w.calls, "End")
	return err
}

var (
	lockWorkspace = uuid.NewV7()
	lockProject   = uuid.NewV7()
	lockCycle     = uuid.NewV7()
	lockCreator   = uuid.NewV7()
)

func newLockWorld() *lockWorld {
	log := &portLog{}
	clock := &portClock{portLog: log}
	cycles := &storedCycles{portLog: log, portClock: clock, cycles: map[uuid.UUID]domain.Cycle{
		lockCycle: {ID: lockCycle, ProjectID: lockProject, WorkspaceID: lockWorkspace, CreatedByID: &lockCreator}}}
	modules := &storedModules{portLog: log}
	return &lockWorld{portLog: log, portClock: clock, storedCycles: cycles, storedModules: modules,
		projectFacts: &projectFacts{portLog: log,
			facts: map[uuid.UUID]ProjectFacts{lockProject: {WorkspaceID: lockWorkspace, Timezone: "UTC", CycleView: true}}},
		decisions:     &decisions{portLog: log, grant: shared.Grant{ProjectRole: shared.RoleMember}},
		memberRoles:   &memberRoles{portLog: log},
		storedLinks:   &storedLinks{portLog: log},
		pageSettings:  &pageSettings{portLog: log},
		progressReads: &progressReads{portLog: log, ofCycles: cycles, ofModules: modules}}
}

func (w *lockWorld) locks() Locks { return NewLocks(w, w, w, w, w) }

func onProject(action shared.Action) write {
	return write{named: named{project: lockProject}, action: action}
}
func onCycle(action shared.Action) write {
	c := lockCycle
	return write{named: named{cycle: &c}, action: action}
}

// run runs w's write, its body recording what it holds.
func (w *lockWorld) run(wr write) (held, error) {
	var got held
	err := w.locks().run(context.Background(), shared.Actor{UserID: uuid.NewV7()}, wr, func(ctx context.Context, h held) error {
		w.log(ctx, "write")
		got = h
		return nil
	})
	return got, err
}

// decided are the steps of a write that decides action, then makes own, its own calls: the precheck's decision,
// outside any transaction; the write gate; in the transaction the project's lock, then the decision again; own; the
// transaction's end, and the gate left last. What the lock path reads among them is this file's and
// lock_modules_test.go's to check, which compare its calls whole.
func decided(action shared.Action, own ...string) []string {
	decision := "Authorize " + string(action)
	return slices.Concat([]string{decision + " outside tx", "Enter 1 outside tx", "Begin", "Lock", decision}, own, []string{"End", "Leave"})
}

// wantRead checks the calls of a read that decides action: decided in its snapshot, it makes own, its own calls, each
// once, and nothing else before the snapshot ends. What it reads to decide is TestReadsOpenTheirSnapshot's.
func (w *lockWorld) wantRead(t *testing.T, action shared.Action, own ...string) {
	t.Helper()
	decision := "Authorize " + string(action)
	sharedtest.WantOrder(t, w.calls, "Begin", decision)
	if got, want := sharedtest.After(t, w.calls, decision), append(own, "End"); !slices.Equal(got, want) {
		t.Errorf("the calls after the decision\n%q\nwant\n%q", got, want)
	}
}

// A write's precheck reads, then decides, outside any transaction; it enters the project's write gate holding
// nothing; in its transaction it locks the project first, reads the cycle again under the lock and decides again;
// the body runs last, and the gate is left once the transaction has ended (M6 design 6).
func TestTheLockPathsOrder(t *testing.T) {
	w := newLockWorld()
	h, err := w.run(onCycle(domain.ActionCycleWrite))
	if err != nil {
		t.Fatal(err)
	}
	want := []string{"GetCycle outside tx", "Facts outside tx", "Authorize cycle.write outside tx", "Enter 1 outside tx", "Begin",
		"Lock", "GetCycle", "Authorize cycle.write", "write", "End", "Leave"}
	if !slices.Equal(w.calls, want) {
		t.Fatalf("calls\n%q\nwant\n%q", w.calls, want)
	}
	if h.projectID != lockProject || h.cycle.ID != lockCycle || h.project.WorkspaceID != lockWorkspace || h.grant != w.grant {
		t.Fatalf("held %+v", h)
	}
	// The decision knows the cycle's creator, whom cycle.delete allows (AllowCreator).
	for _, target := range w.targets {
		if target != (shared.Target{WorkspaceID: lockWorkspace, ProjectID: lockProject, CreatorID: lockCreator}) {
			t.Fatalf("target %+v", target)
		}
	}

	w = newLockWorld()
	if _, err := w.run(onProject(domain.ActionCycleWrite)); err != nil {
		t.Fatal(err)
	}
	want = []string{"Facts outside tx", "Authorize cycle.write outside tx", "Enter 1 outside tx", "Begin", "Lock", "Authorize cycle.write", "write", "End", "Leave"}
	if !slices.Equal(w.calls, want) {
		t.Fatalf("a project write's calls\n%q\nwant\n%q", w.calls, want)
	}
}

// A change of one's own display settings takes the share's way (M6 P3b spec R6), all of it in the write's transaction:
// what it names and its project's facts read, and the decision; then the project FOR SHARE, what it names read again
// under it, and the decision again; the body last. No gate and no write lock.
func TestTheSharePathsOrder(t *testing.T) {
	cycle, module := lockCycle, lockModule
	for _, tt := range []struct {
		object string
		action shared.Action
		on     named
	}{{"GetCycle", domain.ActionCyclePreferences, named{cycle: &cycle}}, {"GetModule", domain.ActionModulePreferences, named{module: &module}}} {
		t.Run(tt.object, func(t *testing.T) {
			w := newModuleWorld()
			err := w.locks().share(context.Background(), shared.Actor{UserID: uuid.NewV7()}, tt.action, tt.on, func(ctx context.Context,
				_ held) error {
				w.log(ctx, "write")
				return nil
			})
			decision := "Authorize " + string(tt.action)
			want := []string{"Begin", tt.object, "Facts", decision, "Share", tt.object, decision, "write", "End"}
			if err != nil || !slices.Equal(w.calls, want) {
				t.Errorf("share() = %v, calls\n%q\nwant\n%q", err, w.calls, want)
			}
		})
	}
}

// The refusals in the order of M6 P1 spec R2: not found (or not visible) before forbidden (the role, or an OwnOnly
// grant on a write) before the archived project before the cycles turned off. Each case also has every later
// condition, so a refusal answered out of order fails here. A precheck refusal takes no gate and no transaction.
func TestTheLockPathsRefusalsInOrder(t *testing.T) {
	forbidden := shared.Forbidden()
	for _, tt := range []struct {
		name  string
		write write
		set   func(*lockWorld)
		want  error
	}{
		{"no project", onProject(domain.ActionCycleWrite), func(w *lockWorld) { delete(w.facts, lockProject) }, domain.ErrProjectNotFound},
		{"project not visible", onProject(domain.ActionCycleWrite), func(w *lockWorld) { w.refusal = shared.ErrNotVisible }, domain.ErrProjectNotFound},
		{"no cycle", onCycle(domain.ActionCycleWrite), func(w *lockWorld) { delete(w.cycles, lockCycle) }, domain.ErrCycleNotFound},
		{"cycle's project not visible", onCycle(domain.ActionCycleWrite), func(w *lockWorld) { w.refusal = shared.ErrNotVisible }, domain.ErrCycleNotFound},
		{"cycle's project gone", onCycle(domain.ActionCycleWrite), func(w *lockWorld) { delete(w.facts, lockProject) }, domain.ErrCycleNotFound},
		{"role refused", onCycle(domain.ActionCycleDelete), func(w *lockWorld) { w.refusal = forbidden }, forbidden},
		{"own only", onCycle(domain.ActionCycleWrite), func(w *lockWorld) { w.grant.OwnOnly = true }, shared.Forbidden()},
		{"project archived", onProject(domain.ActionCycleWrite), func(w *lockWorld) {}, domain.ErrProjectArchived},
		{"cycles off", onCycle(domain.ActionCycleWrite), func(w *lockWorld) { w.facts[lockProject] = ProjectFacts{WorkspaceID: lockWorkspace} }, domain.ErrCyclesDisabled},
	} {
		t.Run(tt.name, func(t *testing.T) {
			w := newLockWorld()
			// Every later condition holds too, unless the case sets the facts itself: the project archived and its cycles off.
			w.facts[lockProject] = ProjectFacts{WorkspaceID: lockWorkspace, Archived: true}
			tt.set(w)
			_, err := w.run(tt.write)
			if !sameRefusal(err, tt.want) {
				t.Fatalf("got %v; want %v", err, tt.want)
			}
			if slices.Contains(w.calls, "Begin") || slices.ContainsFunc(w.calls, func(c string) bool { return len(c) > 5 && c[:5] == "Enter" }) {
				t.Fatalf("a precheck refusal took the gate or a transaction: %q", w.calls)
			}
		})
	}
}

// What committed while the lock waited is decided again under the lock: the project deleted, archived, its cycles
// turned off, the caller removed or demoted, the cycle deleted. The body does not run.
func TestTheLockPathDecidesAgainUnderTheLock(t *testing.T) {
	for _, tt := range []struct {
		name   string
		write  write
		change func(*lockWorld)
		want   error
	}{
		{"project deleted", onProject(domain.ActionCycleWrite), func(w *lockWorld) { delete(w.facts, lockProject) }, domain.ErrProjectNotFound},
		{"cycle's project deleted", onCycle(domain.ActionCycleWrite), func(w *lockWorld) { delete(w.facts, lockProject) }, domain.ErrCycleNotFound},
		{"cycle deleted", onCycle(domain.ActionCycleWrite), func(w *lockWorld) { delete(w.cycles, lockCycle) }, domain.ErrCycleNotFound},
		{"caller removed", onCycle(domain.ActionCycleWrite), func(w *lockWorld) { w.refusal = shared.ErrNotVisible }, domain.ErrCycleNotFound},
		{"caller demoted", onCycle(domain.ActionCycleWrite), func(w *lockWorld) { w.refusal = shared.Forbidden() }, shared.Forbidden()},
		{"guest rule", onProject(domain.ActionCycleWrite), func(w *lockWorld) { w.grant.OwnOnly = true }, shared.Forbidden()},
		{"project archived", onCycle(domain.ActionCycleWrite), func(w *lockWorld) {
			w.facts[lockProject] = ProjectFacts{WorkspaceID: lockWorkspace, Archived: true, CycleView: true}
		}, domain.ErrProjectArchived},
		{"cycles turned off", onProject(domain.ActionCycleWrite), func(w *lockWorld) { w.facts[lockProject] = ProjectFacts{WorkspaceID: lockWorkspace} }, domain.ErrCyclesDisabled},
	} {
		t.Run(tt.name, func(t *testing.T) {
			w := newLockWorld()
			w.onLock = func() { tt.change(w) }
			_, err := w.run(tt.write)
			if !sameRefusal(err, tt.want) {
				t.Fatalf("got %v; want %v", err, tt.want)
			}
			if slices.Contains(w.calls, "write") || w.calls[len(w.calls)-1] != "Leave" {
				t.Fatalf("calls %q: the body ran or the gate was not left last", w.calls)
			}
		})
	}
}

// A refusal of the write gate, or a busy transaction (a lock timeout, 503 through bootstrap's answeredTx), is the
// write's answer; the gate is left on every path after it was entered.
func TestTheLockPathPassesOnGateAndTransactionFailures(t *testing.T) {
	busy := shared.ServerBusy(time.Second)
	w := newLockWorld()
	w.gateFail = busy
	if _, err := w.run(onProject(domain.ActionCycleWrite)); !errors.Is(err, busy) || slices.Contains(w.calls, "Begin") {
		t.Fatalf("gate refusal = %v, calls %q", err, w.calls)
	}
	w = newLockWorld()
	w.busy = busy
	if _, err := w.run(onProject(domain.ActionCycleWrite)); !errors.Is(err, busy) || w.calls[len(w.calls)-1] != "Leave" {
		t.Fatalf("busy transaction = %v, calls %q", err, w.calls)
	}
}

// sameRefusal compares two shared errors by their kind and code, any other error by identity.
func sameRefusal(got, want error) bool {
	var g, w *shared.Error
	if errors.As(got, &g) && errors.As(want, &w) {
		return g.Kind == w.Kind && g.Code == w.Code
	}
	return errors.Is(got, want)
}
