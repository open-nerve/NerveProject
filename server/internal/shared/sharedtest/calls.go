// Package sharedtest holds what the use cases' tests of the modules share.
// Only tests import it (archtest).
package sharedtest

import (
	"slices"
	"strings"
	"testing"
	"unicode"
)

// The assertions below read a log of port calls, as the fakes of a use
// case's tests keep one: a line for each call, its name and its arguments
// separated by spaces, and OutsideTx at the end of one made outside the
// transaction. They name the calls a test is about, its steps, and leave
// the others alone, so a read added to a use case, or to the lock path its
// writes share, fails only the test whose contract it is.
//
// A step is a call's name, alone ("Lock") or with its first arguments
// ("Lock web"), whole words: "Lock" is not a step of "LockMany web". The
// step of a call made outside the transaction ends in OutsideTx, as the call
// does ("Find outside tx", "Find web outside tx"): a call that moved into
// the transaction, or out of it, is another step.
//
// The whole log, call for call, is asserted only by the tests of a lock
// path: that nothing comes between two locks, or after the last one, is
// theirs to hold, and no relative order says it.

// OutsideTx ends the line of a call made outside the transaction.
const OutsideTx = " outside tx"

// WantOrder checks that calls has steps in this order, whatever comes
// between them. Each step is looked for after the one before it, so a read
// that must be made under a lock is named after the lock, and one made
// before it does not count.
func WantOrder(t testing.TB, calls []string, steps ...string) {
	t.Helper()
	follow(t, calls, steps)
}

// follow is WantOrder; it answers how many of calls came after the last step,
// and whether steps were there.
func follow(t testing.TB, calls, steps []string) (after int, ok bool) {
	t.Helper()
	next := 0
	for i, step := range steps {
		at := indexOf(calls[next:], step)
		if at < 0 {
			t.Errorf("no %q%s; the calls were%s", step, afterEach(steps[:i]), listed(calls))
			return 0, false
		}
		next += at + 1
	}
	return len(calls) - next, true
}

// WantWrites checks the calls of a use case that writes: steps, in this order
// (WantOrder), and no write and no reading of the clock but those among them
// (mustBeNamed). So a row stored beside what the test names or stored twice,
// and a moment read before the lock and again after it, still fail it, while
// a read it does not name does not. With no write among steps, nothing was
// written: a refusal, or a change that changes nothing.
func WantWrites(t testing.TB, calls []string, steps ...string) {
	t.Helper()
	WantOrder(t, calls, steps...)
	got, want := named(calls), named(steps)
	if !slices.EqualFunc(got, want, isStep) {
		t.Errorf("the writes and the clock's readings were%s\nwant%s", listed(got), listed(want))
	}
}

// WantNone checks that calls has none of steps. A step that does not end in
// OutsideTx is refused wherever it was called, in the transaction or not.
func WantNone(t testing.TB, calls []string, steps ...string) {
	t.Helper()
	for _, step := range steps {
		if at := indexOf(calls, step); at >= 0 || indexOf(calls, step+OutsideTx) >= 0 {
			t.Errorf("a call of %q; want none, the calls were%s", step, listed(calls))
		}
	}
}

// WantStoppedAt checks that calls has steps in this order (WantOrder) and
// nothing after the last of them: of one step, its first call is the last call.
func WantStoppedAt(t testing.TB, calls []string, steps ...string) {
	t.Helper()
	if after, ok := follow(t, calls, steps); ok && after > 0 {
		t.Errorf("%d calls after %s; want none, the calls were%s", after, strings.Join(steps, ", "), listed(calls))
	}
}

// After are the calls after the first of step. A read whose own part makes each
// call once, whatever the rows it answers, compares that part whole from its
// decision on, and leaves how it was decided to the test of what decides it.
func After(t testing.TB, calls []string, step string) []string {
	t.Helper()
	at := indexOf(calls, step)
	if at < 0 {
		t.Errorf("no %q; the calls were%s", step, listed(calls))
		return nil
	}
	return calls[at+1:]
}

// Through are the steps of a use case up to its first call of step: those of
// one that stopped there.
func Through(steps []string, step string) []string {
	at := indexOf(steps, step)
	if at < 0 {
		panic("sharedtest: no " + step + " among the steps" + listed(steps))
	}
	return steps[:at+1]
}

// writeVerbs begin the names of the port calls that change something: rows, a
// project's counter, or, by publishing it, what an event's subscribers write.
// A fake whose port writes under another verb adds it here.
var writeVerbs = []string{"Accept", "Create", "Decline", "Delete", "Demote", "Detach", "End", "Enqueue", "Ensure", "Freeze", "Insert", "Mark", "Next",
	"Publish", "Reactivate", "Record", "Remove", "Restore", "Set", "Transfer", "Triage", "Trim", "Update", "Upsert"}

// mustBeNamed reports whether WantWrites wants call among its steps: a
// reading of the clock ("Now"), or a write, whose name is one of writeVerbs or
// begins with one as a word ("DeleteIssue", not the read "DeletedAt"), in
// either case of its first letter. "End" alone is the end of a transaction, as
// "Begin" is its beginning.
func mustBeNamed(call string) bool {
	name, _, _ := strings.Cut(call, " ")
	if name == "" {
		return false
	}
	name = strings.ToUpper(name[:1]) + name[1:]
	return name == "Now" || slices.ContainsFunc(writeVerbs, func(verb string) bool {
		rest, ok := strings.CutPrefix(name, verb)
		if rest == "" {
			return ok && verb != "End"
		}
		return ok && unicode.IsUpper(rune(rest[0]))
	})
}

func named(calls []string) []string {
	return slices.DeleteFunc(slices.Clone(calls), func(call string) bool { return !mustBeNamed(call) })
}

// isStep reports whether call is a call of step.
func isStep(call, step string) bool {
	line, out := strings.CutSuffix(call, OutsideTx)
	name, outside := strings.CutSuffix(step, OutsideTx)
	return out == outside && (line == name || strings.HasPrefix(line, name+" "))
}

// indexOf is the index of the first of calls that is step, -1 for none.
func indexOf(calls []string, step string) int {
	return slices.IndexFunc(calls, func(call string) bool { return isStep(call, step) })
}

// afterEach says which steps the one missed was looked for after.
func afterEach(steps []string) string {
	if len(steps) == 0 {
		return ""
	}
	return " after " + strings.Join(steps, ", ")
}

// listed is calls, one a line.
func listed(calls []string) string {
	if len(calls) == 0 {
		return " none"
	}
	return ":\n  " + strings.Join(calls, "\n  ")
}
