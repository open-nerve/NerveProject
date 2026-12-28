package sharedtest_test

import (
	"fmt"
	"slices"
	"strings"
	"testing"

	"github.com/open-nerve/NerveProject/server/internal/shared/sharedtest"
)

// The calls of a write, as the use cases' fakes log them.
var written = []string{"Find web outside tx", "Authorize alice issue.write outside tx", "Begin", "Lock web", "Find web",
	"Authorize alice issue.write", "Now", "UpdateIssue 7 a name", "Publish issue.updated"}

// Each assertion lets through what it names and fails what it does not:
// a step missing, before its place, on the other side of the transaction, or
// whose name only begins the call's.
func TestTheAssertionsTellTheCallsApart(t *testing.T) {
	order := func(steps ...string) func(testing.TB, []string) {
		return func(t testing.TB, calls []string) { sharedtest.WantOrder(t, calls, steps...) }
	}
	writes := func(steps ...string) func(testing.TB, []string) {
		return func(t testing.TB, calls []string) { sharedtest.WantWrites(t, calls, steps...) }
	}
	stopped := func(steps ...string) func(testing.TB, []string) {
		return func(t testing.TB, calls []string) { sharedtest.WantStoppedAt(t, calls, steps...) }
	}
	for _, tt := range []struct {
		name  string
		check func(testing.TB, []string)
		calls []string
		want  []string // what each failure names, none when it passes
	}{
		{"the order, others between", order("Lock web", "Authorize alice issue.write", "Now", "UpdateIssue"), written, nil},
		{"a call by its name alone", order("Begin", "Lock", "UpdateIssue 7"), written, nil},
		{"outside the transaction, by name and by arguments", order("Find outside tx", "Authorize alice outside tx", "Begin"), written, nil},
		{"the same call twice", order("Find web outside tx", "Find web"), written, nil},
		{"out of order", order("Now", "Lock"), written, []string{`no "Lock" after Now`}},
		{"called before the lock only", order("Lock", "Find"), slices.Concat(written[:4], []string{"Now"}), []string{`no "Find" after Lock`}},
		{"called outside the transaction only", order("Find"), written[:2], []string{`no "Find"`}},
		{"called inside the transaction only", order("Now outside tx"), written, []string{`no "Now outside tx"`}},
		{"a longer name", order("Update"), written, []string{`no "Update"`}},
		{"a longer argument", order("Lock we"), written, []string{`no "Lock we"`}},
		{"a step once, asked for twice", order("Now", "Now"), written, []string{`no "Now" after Now`}},
		{"no calls", order("Begin"), nil, []string{"the calls were none"}},

		{"the writes, a read not named", writes("Lock web", "Now", "UpdateIssue", "Publish"), written, nil},
		{"a write not named", writes("Lock web", "Now", "UpdateIssue"), written, []string{"\n  Publish issue.updated\nwant"}},
		{"a write once more", writes("Now", "UpdateIssue", "Publish"), slices.Concat(written, []string{"UpdateIssue 7 a name"}),
			[]string{"\n  UpdateIssue 7 a name\nwant"}},
		{"a write not made", writes("Now", "UpdateIssue", "InsertActivities", "Publish"), written, []string{`no "InsertActivities"`, "readings were"}},
		{"the clock read before the lock too", writes("Lock", "Now", "UpdateIssue", "Publish"), slices.Concat([]string{"Now"}, written),
			[]string{"were:\n  Now\n  Now\n"}},
		{"nothing written", writes("Begin", "Lock"), []string{"Begin", "Lock web", "DeletedAt", "GetIssue 7", "End"}, nil},
		{"a call under a verb no list has", writes("Begin", "Lock"), []string{"Begin", "Lock web", "Obliterate 7", "End"}, []string{"were:\n  Obliterate 7\nwant none"}},
		{"a clock under its owner's name", writes("Begin"), []string{"Begin", "Answers.Now"}, []string{"were:\n  Answers.Now\nwant none"}},
		{"something written", writes("Begin"), []string{"Begin", "Next web", "End"}, []string{"were:\n  Next web\nwant none"}},
		{"written in lower case", writes("begin write", "now"), []string{"begin write", "now", "insert"}, []string{"were:\n  now\n  insert\nwant:\n  now"}},

		{"stopped at its last call", stopped("Publish"), written, nil},
		{"stopped outside the transaction", stopped("Authorize outside tx"), written[:2], nil},
		{"went on", stopped("Now"), written, []string{"2 calls after Now"}},
		{"called again at the end", stopped("Now"), slices.Concat(written, []string{"Now"}), []string{"3 calls after Now"}},
		{"never got there", stopped("Insert"), written, []string{`no "Insert"`}},
		{"stopped at its second call", stopped("Begin", "Lock", "Find"), written[:5], nil},
		{"went on after its second call", stopped("Begin", "Lock", "Find"), written[:6], []string{"1 calls after Begin, Lock, Find"}},
		{"stopped before the transaction instead", stopped("Authorize"), written[:2], []string{`no "Authorize"`}},
	} {
		t.Run(tt.name, func(t *testing.T) {
			var got failures
			tt.check(&got, tt.calls)
			if len(got.said) != len(tt.want) {
				t.Fatalf("failed with %q, want %d failures", got.said, len(tt.want))
			}
			for i, said := range got.said {
				if !strings.Contains(said, tt.want[i]) {
					t.Errorf("failed with %q, want it to name %s", said, tt.want[i])
				}
			}
		})
	}
}

// WantNone fails a call that was made, and a name under which no fake of the
// package logs a method that the package calls: one misspelt, one a port's
// method no longer has, one no fake logs. It would hold nothing.
func TestWantNone(t *testing.T) {
	t.Chdir("testdata/usecase")
	calls := []string{"Enter web outside tx", "Begin", "Answers.Now"}
	for _, tt := range []struct {
		step string
		want string // what the failure says, "" for none
	}{
		{"LockMany", ""},
		{"LockMany web", ""},
		{"Enter outside tx", `a call of "Enter outside tx"; want none`},
		{"Enter", `a call of "Enter"; want none`},
		{"Enter ops", ""},
		{"Begin", `a call of "Begin"; want none`},
		{"Answers.Now", `a call of "Answers.Now"; want none`},
		{"Authorize", ""},
		{"Entr", `as "Entr", so no call`},
		{"Lock", `as "Lock", so no call`},
		{"Now", `as "Now", so no call`},
		{"Renamed", `as "Renamed", so no call`},
		{"Before", `as "Before", so no call`},
		{"Silent", `as "Silent", so no call`},
		{"Forgotten", `as "Forgotten", so no call`},
	} {
		t.Run(tt.step, func(t *testing.T) {
			var got failures
			sharedtest.WantNone(&got, calls, tt.step)
			if said := strings.Join(got.said, "\n"); (tt.want == "") != (said == "") || !strings.Contains(said, tt.want) {
				t.Errorf("failed with %q; want %q", said, tt.want)
			}
		})
	}
}

// After begins behind the first call of its step, and fails without one.
func TestAfter(t *testing.T) {
	var got failures
	if calls := sharedtest.After(&got, written, "Find"); !slices.Equal(calls, written[5:]) || len(got.said) != 0 {
		t.Errorf("After(Find) = %q, failing with %q; want %q", calls, got.said, written[5:])
	}
	if calls := sharedtest.After(&got, written, "Insert"); calls != nil || len(got.said) != 1 {
		t.Errorf("After(Insert) = %q, failing with %q; want none, and one failure", calls, got.said)
	}
}

// Through ends at the first call of its step.
func TestThrough(t *testing.T) {
	if got, want := sharedtest.Through(written, "Find"), written[:5]; !slices.Equal(got, want) {
		t.Errorf("Through(Find) = %q, want %q", got, want)
	}
	defer func() {
		if recover() == nil {
			t.Error("Through() of a step that is not there answered, want a panic")
		}
	}()
	sharedtest.Through(written, "Insert")
}

// A failure lists the calls one a line, in full.
func TestAFailureListsTheCalls(t *testing.T) {
	var got failures
	sharedtest.WantOrder(&got, written, "Begin", "Enter")
	if want := "no \"Enter\" after Begin; the calls were:\n  " + strings.Join(written, "\n  "); len(got.said) != 1 || got.said[0] != want {
		t.Errorf("failed with %q, want %q", got.said, want)
	}
}

// failures is a testing.TB that keeps what an assertion fails with.
type failures struct {
	testing.TB
	said []string
}

func (*failures) Helper() {}

func (f *failures) Errorf(format string, args ...any) {
	f.said = append(f.said, fmt.Sprintf(format, args...))
}
