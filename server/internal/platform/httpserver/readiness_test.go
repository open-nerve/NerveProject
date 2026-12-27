package httpserver

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"sync"
	"sync/atomic"
	"testing"
	"testing/synctest"
	"time"
)

// probe is what GET /readyz answers on router.
func probe(router *Router) int {
	return serve(router, httptest.NewRequest(http.MethodGet, "/readyz", nil)).Code
}

// However often /readyz is asked, its checks run at most once in a second,
// and what they found is not given for longer: neither that nerve is ready
// nor that it is not.
func TestReadyzAsksItsChecksOnceASecond(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		runs, down := 0, false
		router := NewRouter(slog.New(slog.DiscardHandler), Check{Name: "database", Run: func(context.Context) error {
			runs++
			if down {
				return errors.New("down")
			}
			return nil
		}})
		for second, want := range []int{http.StatusOK, http.StatusServiceUnavailable, http.StatusOK} {
			down = want != http.StatusOK
			for range 100 {
				if got := probe(router); got != want {
					t.Fatalf("second %d: GET /readyz = %d, want %d", second, got, want)
				}
				time.Sleep(time.Second / 100)
			}
			if runs != second+1 {
				t.Errorf("after second %d the checks ran %d times, want %d", second, runs, second+1)
			}
		}
	})
}

// Probes that come while the checks run wait for that one run's answer.
func TestReadyzRunsItsChecksOnceForProbesAtOnce(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		var runs atomic.Int32
		router := NewRouter(slog.New(slog.DiscardHandler), Check{Name: "database", Run: func(context.Context) error {
			runs.Add(1)
			time.Sleep(readinessTimeout - time.Millisecond)
			return nil
		}})
		started := time.Now()
		var probes sync.WaitGroup
		for range 50 {
			probes.Go(func() {
				if got := probe(router); got != http.StatusOK {
					t.Errorf("GET /readyz = %d, want 200", got)
				}
			})
		}
		probes.Wait()
		if took := time.Since(started); runs.Load() != 1 || took >= readinessTimeout {
			t.Errorf("the checks ran %d times and the probes took %v, want one run and under %v", runs.Load(), took, readinessTimeout)
		}
	})
}

// The answer is every probe's: one that gave up does not make it a failure.
func TestReadyzOutlivesTheProbeThatAskedFirst(t *testing.T) {
	router := NewRouter(slog.New(slog.DiscardHandler), Check{Name: "database", Run: func(ctx context.Context) error { return ctx.Err() }})
	gone, cancel := context.WithCancel(t.Context())
	cancel()
	serve(router, httptest.NewRequest(http.MethodGet, "/readyz", nil).WithContext(gone))

	if got := probe(router); got != http.StatusOK {
		t.Errorf("GET /readyz after a probe that gave up = %d, want 200", got)
	}
}
