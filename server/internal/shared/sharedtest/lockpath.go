package sharedtest

import (
	"slices"
	"strings"
	"testing"
)

// Where a use case stopped, for LockPath.WantGotTo, when that is no step of
// its own.
const (
	// AtItsInput is before any port is called.
	AtItsInput = ""
	// UnderTheLock is by the lock path, or by what the write then finds in what
	// the lock path read, before a call of its own.
	UnderTheLock = "under the lock"
)

// LockPath are the names of the ports that the lock path of a module's writes
// calls in their transaction. A table of refusals names what refuses in it
// UnderTheLock: how far the path got, call by call, is its own test's, so a
// read added to it fails no other.
type LockPath []string

// WantGotTo checks how far a use case that logged calls got: through steps to
// the last of them, its last call, with no write and no reading of the clock
// but those among them (WantStoppedAt, WantWrites); with none, or AtItsInput,
// it called no port. Before UnderTheLock, steps are all the write's own calls
// in the transaction, such as a check of its caller before the lock path's
// first lock. A write that entered its write gate has left it, last of all,
// unless it stopped at the gate.
func (p LockPath) WantGotTo(t testing.TB, calls []string, steps ...string) {
	t.Helper()
	calls = p.ended(t, calls)
	if len(steps) == 0 || steps[0] == AtItsInput {
		if len(calls) != 0 {
			t.Errorf("the calls were%s\nwant none", listed(calls))
		}
		return
	}
	before, last := steps[:len(steps)-1], steps[len(steps)-1]
	if last != UnderTheLock {
		WantWrites(t, calls, steps...)
		WantStoppedAt(t, calls, steps...)
		return
	}
	begun := indexOf(calls, "Begin")
	if begun < 0 {
		t.Errorf("no transaction begun; the calls were%s", listed(calls))
		return
	}
	if own := slices.DeleteFunc(slices.Clone(calls[begun+1:]), p.holds); !slices.EqualFunc(own, before, isStep) {
		t.Errorf("the write's own calls under the lock were%s\nwant%s", listed(own), listed(before))
	}
}

// Stopped are the steps, as WantGotTo has them, of a write that stopped at
// at, all being its steps when nothing stops it: up to all's first call of at;
// or, UnderTheLock, the write's own before the path's first.
func (p LockPath) Stopped(all []string, at string) []string {
	if at != UnderTheLock {
		return Through(all, at)
	}
	own := all[indexOf(all, "Begin")+1:]
	return append(slices.Clone(own[:slices.IndexFunc(own, p.holds)]), UnderTheLock)
}

// holds reports whether call is one of the path's.
func (p LockPath) holds(call string) bool {
	name, _, _ := strings.Cut(call, " ")
	return slices.Contains(p, name)
}

// ended is calls without what a use case logs as it ends, whatever stopped it:
// its transaction's end, then its leaving of the write gate, which it fails to
// have done when it entered one and went on.
func (p LockPath) ended(t testing.TB, calls []string) []string {
	t.Helper()
	entered := slices.IndexFunc(calls, func(call string) bool { return strings.HasPrefix(call, "Enter ") })
	left := len(calls) > 0 && strings.HasPrefix(calls[len(calls)-1]+" ", "Leave ")
	if entered >= 0 && entered < len(calls)-1 && !left {
		t.Errorf("the write gate was not left last; the calls were%s", listed(calls))
	}
	if left {
		calls = calls[:len(calls)-1]
	}
	if len(calls) > 0 && calls[len(calls)-1] == "End" {
		calls = calls[:len(calls)-1]
	}
	return calls
}
