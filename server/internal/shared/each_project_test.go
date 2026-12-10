package shared_test

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"strings"
	"testing"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// inTx marks the context of a round's transaction.
type inTx struct{}

// rounds is a TxManager over a log of calls: each transaction logs Begin, runs fn in a context marked inTx, and
// logs Commit, or Rollback when fn fails; with cancel set, it ends the round's context once the left-th
// transaction has ended.
type rounds struct {
	calls  []string
	left   int
	cancel context.CancelFunc
}

func (r *rounds) WithinTx(ctx context.Context, fn func(context.Context) error) error {
	r.calls = append(r.calls, "Begin")
	err := fn(context.WithValue(ctx, inTx{}, true))
	r.calls = append(r.calls, map[bool]string{true: "Commit", false: "Rollback"}[err == nil])
	if r.left--; r.left == 0 && r.cancel != nil {
		r.cancel()
	}
	return err
}

// lockTimeout is a failure of a type of its own, as PostgreSQL's errors are, for errors.As.
type lockTimeout struct{ project string }

func (e *lockTimeout) Error() string { return e.project + "'s lock times out" }

// projects are n projects, P0 to P(n-1), and their names by id.
func projects(n int) ([]uuid.UUID, map[uuid.UUID]string) {
	ids, names := make([]uuid.UUID, n), map[uuid.UUID]string{}
	for i := range ids {
		ids[i] = uuid.NewV7()
		names[ids[i]] = fmt.Sprintf("P%d", i)
	}
	return ids, names
}

// round is fn for EachProject over tx's log: it logs each project's name, and " outside tx" when its context is
// not the transaction's, then answers its count from counts, with its failure from fails, if any: a count that
// comes with a failure is not counted.
func round(r *rounds, names map[uuid.UUID]string, counts map[string]int, fails map[string]error) func(context.Context, uuid.UUID) (int, error) {
	return func(ctx context.Context, id uuid.UUID) (int, error) {
		call := names[id]
		if ctx.Value(inTx{}) != true {
			call += " outside tx"
		}
		r.calls = append(r.calls, call)
		return counts[names[id]], fails[names[id]]
	}
}

// A project's failure does not stop the round (M8 P5 spec §2.5): P0, P1, whose round fails, and P2, each in a
// transaction of its own; P1's is rolled back alone, P0's and P2's are committed and counted, and the round answers
// P1's error whole, with P1's id.
func TestEachProjectGoesOnPastAFailedProject(t *testing.T) {
	ids, names := projects(3)
	failure := &lockTimeout{project: "P1"}
	r := &rounds{}
	n, err := shared.EachProject(context.Background(), r, ids, round(r, names, map[string]int{"P0": 1, "P1": 10, "P2": 100}, map[string]error{"P1": failure}))
	if n != 101 {
		t.Errorf("EachProject counts %d; want P0's 1 and P2's 100, not the 10 of P1, rolled back", n)
	}
	if want := []string{"Begin", "P0", "Commit", "Begin", "P1", "Rollback", "Begin", "P2", "Commit"}; !slices.Equal(r.calls, want) {
		t.Errorf("calls %q; want %q", r.calls, want)
	}
	var timeout *lockTimeout
	if !errors.Is(err, failure) || !errors.As(err, &timeout) || timeout != failure {
		t.Errorf("EachProject's error %v; want P1's failure, whole through errors.Is and errors.As", err)
	}
	if err == nil || !strings.Contains(err.Error(), "project "+ids[1].String()+": ") {
		t.Errorf("EachProject's error %v; want it with P1's id %s", err, ids[1])
	}
}

// The round stops as its context ends, before the next project, and answers the failures before it with the
// context's error last: P0 fails, P1 commits, the context ends, and P2 is not tried.
func TestEachProjectStopsAtItsContextsEnd(t *testing.T) {
	ids, names := projects(3)
	failure := errors.New("P0's round fails")
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	r := &rounds{left: 2, cancel: cancel}
	n, err := shared.EachProject(ctx, r, ids, round(r, names, map[string]int{"P1": 2, "P2": 4}, map[string]error{"P0": failure}))
	if n != 2 || !errors.Is(err, failure) || !strings.Contains(err.Error(), ids[0].String()) || !errors.Is(err, context.Canceled) {
		t.Fatalf("EachProject = %d, %v; want P1's 2, P0's failure with its id %s and the context's end", n, err, ids[0])
	}
	var joined interface{ Unwrap() []error }
	if !errors.As(err, &joined) || !errors.Is(joined.Unwrap()[len(joined.Unwrap())-1], context.Canceled) {
		t.Errorf("EachProject's error %q; want the context's error last", err)
	}
	if slices.Contains(r.calls, "P2") {
		t.Errorf("calls %q; want P2 not tried", r.calls)
	}
}

// Every project failing, as when the pool is lost midway, the round goes through them all, and its error keeps the
// first 5 projects' errors whole, with their ids, and counts the rest.
func TestEachProjectBoundsItsError(t *testing.T) {
	ids, names := projects(7)
	fails := map[string]error{}
	for _, id := range ids {
		fails[names[id]] = fmt.Errorf("%s's round fails", names[id])
	}
	r := &rounds{}
	n, err := shared.EachProject(context.Background(), r, ids, round(r, names, map[string]int{}, fails))
	if n != 0 || err == nil {
		t.Fatalf("EachProject = %d, %v; want none counted and the failures", n, err)
	}
	for i, id := range ids {
		if !slices.Contains(r.calls, names[id]) {
			t.Errorf("P%d is not tried; want every project tried", i)
		}
		kept, named := errors.Is(err, fails[names[id]]), strings.Contains(err.Error(), id.String())
		if kept != (i < 5) || named != (i < 5) {
			t.Errorf("P%d's error in the round's %t, its id %t; want %t", i, kept, named, i < 5)
		}
	}
	var joined interface{ Unwrap() []error }
	if !errors.As(err, &joined) || len(joined.Unwrap()) != 6 || joined.Unwrap()[5].Error() != "and 2 more of the projects failed" {
		t.Errorf("the round's error %q; want the first 5 projects' errors and that 2 more failed", err)
	}
}
