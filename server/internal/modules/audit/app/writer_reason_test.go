package app

import (
	"context"
	"encoding/json"
	"errors"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/open-nerve/NerveProject/server/internal/modules/audit/domain"
)

// reasons are the errors the WARNs of calls dropped told so far, in order,
// "" for a WARN that told none.
func (x *world) reasons() []string {
	x.t.Helper()
	x.logged.mu.Lock()
	defer x.logged.mu.Unlock()
	var out []string
	for line := range strings.Lines(x.logged.buf.String()) {
		var e struct{ Level, Msg, Error string }
		if err := json.Unmarshal([]byte(line), &e); err != nil {
			x.t.Fatalf("log line %q: %v", line, err)
		}
		if e.Level == "WARN" && e.Msg == "api call log dropped" {
			out = append(out, e.Error)
		}
	}
	return out
}

// The WARN tells why calls were dropped (M8 P3a whole-branch review, minor
// 1): the text of the last write failure since the WARN before it, as the
// store answered it, the adapter's text of a PostgreSQL error being its
// message and SQLSTATE alone. Two batches of one tick fail, each its own way:
// the WARN counts both and tells the second's error. A minute on, a WARN of a
// call the buffer could not take, while a tick's write waits in the store,
// tells no error: the one told before is not told again.
func TestTheWarnTellsTheLastWriteFailure(t *testing.T) {
	x := newWorld(t)
	gate, release := call(20_000), make(chan struct{})
	entered := make(chan struct{}, 1)
	x.store.answer = func(_ context.Context, batch []domain.Call) error {
		switch batch[0] {
		case call(0):
			return errors.New("the first batch: refused")
		case call(500):
			return errors.New("the second batch: refused")
		case gate:
			entered <- struct{}{}
			<-release
		}
		return nil
	}
	x.add(0, 1200)
	x.start(time.Hour)
	await(t, "the third batch written", func() bool { return x.store.count() == 200 })
	await(t, "the first WARN", func() bool { return len(x.warnings()) == 1 })
	if got := x.warnings()[0]; got != dropped(0, 1000) || !slices.Equal(x.reasons(), []string{"the second batch: refused"}) {
		t.Errorf("WARN %+v telling %q; want %+v telling the second batch's error", got, x.reasons(), dropped(0, 1000))
	}

	x.runtime.move(time.Minute)
	x.add(20_000, 20_500) // 500 kick a tick, whose write waits at the gate
	awaitEntered(t, entered)
	x.add(30_000, 40_001) // the buffer full one call past 10 000
	close(release)
	await(t, "the second WARN", func() bool { return len(x.warnings()) == 2 })
	if got := x.warnings()[1]; got != dropped(1, 0) || !slices.Equal(x.reasons(), []string{"the second batch: refused", ""}) {
		t.Errorf("WARN %+v, the WARNs telling %q; want %+v telling no error", got, x.reasons(), dropped(1, 0))
	}
}
