package sharedtest_test

import (
	"slices"
	"strings"
	"testing"

	"github.com/open-nerve/NerveProject/server/internal/shared/sharedtest"
)

// How far a write got: at its input, at a step before or in the transaction,
// or under its lock, whatever the lock path reads there; the end of its
// transaction and of its place in the write gate do not count, but a place it
// kept does.
func TestWantGotTo(t *testing.T) {
	locks := sharedtest.LockPath{"Lock", "Find", "Authorize"}
	precheck := []string{"Find web outside tx", "Authorize alice issue.write outside tx"}
	locked := slices.Concat(precheck, []string{"Enter web outside tx", "Begin", "Lock web", "Find web", "Authorize alice issue.write"})
	ended := func(calls ...string) []string { return slices.Concat(locked, calls, []string{"End", "Leave web"}) }
	for _, tt := range []struct {
		name  string
		calls []string
		steps []string
		want  []string // what each failure names, none when it passes
	}{
		{"its input", nil, []string{sharedtest.AtItsInput}, nil},
		{"not its input", precheck, []string{sharedtest.AtItsInput}, []string{"Find web outside tx"}},
		{"the precheck", precheck, []string{"Authorize outside tx"}, nil},
		{"past the precheck", ended(), []string{"Authorize outside tx"}, []string{"calls after Authorize outside tx"}},
		{"no steps", precheck, nil, []string{"want none"}},
		{"at the gate", locked[:3], []string{"Enter outside tx"}, nil},
		{"under the lock", ended(), []string{sharedtest.UnderTheLock}, nil},
		{"under the lock, one more read of the path's", ended("Find ops"), []string{sharedtest.UnderTheLock}, nil},
		{"under the lock, past it", ended("States web", "Now"), []string{sharedtest.UnderTheLock}, []string{"States web\n  Now"}},
		{"under the lock, its caller checked", slices.Concat([]string{"Begin", "Now", "LockCaller alice"}, locked[4:]),
			[]string{"Now", "LockCaller", sharedtest.UnderTheLock}, nil},
		{"under the lock, refused before it", precheck, []string{sharedtest.UnderTheLock}, []string{"no transaction begun"}},
		{"a check of its own", ended("States web", "Labels web"), []string{"Labels"}, nil},
		{"a check of its own, the clock read", ended("Now", "Labels web"), []string{"Labels"}, []string{"readings were"}},
		{"after a write", ended("Now", "UpdateIssue 7"), []string{"Now", "UpdateIssue"}, nil},
		{"a place in the gate kept", locked, []string{sharedtest.UnderTheLock}, []string{"not left last"}},
	} {
		t.Run(tt.name, func(t *testing.T) {
			var got failures
			locks.WantGotTo(&got, tt.calls, tt.steps...)
			if len(got.said) != len(tt.want) {
				t.Fatalf("failed with %q, want %d failures", got.said, len(tt.want))
			}
			for i, said := range got.said {
				if !strings.Contains(said, tt.want[i]) {
					t.Errorf("failed with %q, want it to name %q", said, tt.want[i])
				}
			}
		})
	}
}

// The steps of a write that stopped at one of its own, or in its lock path,
// after what it does before the path.
func TestStopped(t *testing.T) {
	locks := sharedtest.LockPath{"Lock", "Authorize"}
	plain := []string{"Begin", "Lock web", "Authorize alice", "Now", "UpdateIssue 7"}
	checked := slices.Concat([]string{"Begin", "Now", "LockCaller alice"}, plain[1:])
	for _, tt := range []struct {
		name string
		all  []string
		at   string
		want []string
	}{
		{"at its write", plain, "UpdateIssue", plain},
		{"at its clock", plain, "Now", plain[:4]},
		{"under the lock", plain, sharedtest.UnderTheLock, []string{sharedtest.UnderTheLock}},
		{"under the lock, its caller checked", checked, sharedtest.UnderTheLock, []string{"Now", "LockCaller alice", sharedtest.UnderTheLock}},
	} {
		if got := locks.Stopped(tt.all, tt.at); !slices.Equal(got, tt.want) {
			t.Errorf("%s: Stopped() = %q, want %q", tt.name, got, tt.want)
		}
	}
}
