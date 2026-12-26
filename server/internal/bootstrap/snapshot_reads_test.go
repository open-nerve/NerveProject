package bootstrap

import (
	"context"
	"net/http"
	"strings"
	"testing"
	"time"
)

// snapshotStop stops an observed request at its read-only snapshot: before
// the snapshot is taken, the request authenticated and its transaction not
// yet begun; or, after, once its first statement has taken it.
type snapshotStop struct {
	*gate
	after bool
	met   bool // its BEGIN has started: the request is stopped once
	begun bool // that was the last statement: the next one takes the snapshot
}

type snapshotTakenKey struct{}

// started is called as each of the request's statements starts. A stop that
// nobody ends is ended by the gate, or by the request's own deadline: the
// test that awaits its answer fails then, not the statement.
func (s *snapshotStop) started(ctx context.Context, sql string) context.Context {
	if s.begun {
		s.begun = false
		return context.WithValue(ctx, snapshotTakenKey{}, s)
	}
	if s.met || !strings.EqualFold(sql, "begin isolation level repeatable read read only") {
		return ctx
	}
	s.met = true
	if s.after {
		s.begun = true
	} else {
		_ = s.wait(ctx)
	}
	return ctx
}

// endedInSnapshot is called as each statement ends, its rows read.
func endedInSnapshot(ctx context.Context) {
	if s, ok := ctx.Value(snapshotTakenKey{}).(*snapshotStop); ok {
		_ = s.wait(ctx)
	}
}

// stopAtSnapshot sends req and returns once it has stopped at its read-only
// snapshot, before or after it is taken. resume lets the request go on and
// is its answer, checked against the contract. A request that takes no such
// snapshot fails the test.
func (w issueWorld) stopAtSnapshot(t *testing.T, req *http.Request, after bool) (resume func() answer) {
	t.Helper()
	stop := &snapshotStop{gate: newGate(), after: after}
	w.observe(req).stop = stop
	t.Cleanup(func() { requestOpen(stop.gate) })
	answered := sendInBackground(req)
	select {
	case <-stop.held:
	case got := <-answered:
		t.Fatalf("%s %s was answered without a read-only snapshot: %v %s %v", req.Method, req.URL.Path, got.res, got.body, got.err)
	case <-time.After(5 * time.Second):
		t.Fatalf("%s %s reached no read-only snapshot within 5s", req.Method, req.URL.Path)
	}
	return func() answer {
		t.Helper()
		requestOpen(stop.gate)
		got := receiveWithin(t, answered, 5*time.Second, "answer to "+req.Method+" "+req.URL.Path)
		if got.err != nil {
			t.Fatalf("%s %s: %v", req.Method, req.URL.Path, got.err)
		}
		w.contract.CheckResponse(t, req, got.res)
		return got
	}
}
