package httpserver

import (
	"context"
	"log/slog"
	"net/http"
	"time"
)

const (
	// readinessTimeout bounds one run of the checks, so a hung dependency
	// answers 503 instead of hanging the probe.
	readinessTimeout = 2 * time.Second
	// readinessAge is how long /readyz gives the answer of one run: the checks
	// ask the database, and who probes, and how often, is not nerve's to say.
	// It is also how much later a nerve that is ready no more says so.
	readinessAge = time.Second
)

// Check is one readiness condition, such as "the database answers".
type Check struct {
	Name string
	Run  func(ctx context.Context) error
}

// readiness is GET /readyz: it runs the checks in order, and the first that
// fails answers 503. Every probe within readinessAge of a run, or that came
// during it, gets that run's answer.
type readiness struct {
	checks []Check
	logger *slog.Logger
	// turn holds a value while a probe is at the two fields below.
	turn   chan struct{}
	ran    time.Time // when the last run ended
	failed string    // the check that failed in it, or empty
}

func newReadiness(logger *slog.Logger, checks []Check) *readiness {
	return &readiness{checks: checks, logger: logger, turn: make(chan struct{}, 1)}
}

func (r *readiness) ServeHTTP(w http.ResponseWriter, req *http.Request) {
	if failed := r.failedCheck(req.Context()); failed != "" {
		WriteProblem(w, Problem{
			Status: http.StatusServiceUnavailable,
			Code:   CodeNotReady,
			Title:  http.StatusText(http.StatusServiceUnavailable),
			Detail: failed + " is not ready",
		})
		return
	}
	writeStatusOK(w)
}

// failedCheck is the check that keeps nerve from being ready, or empty.
func (r *readiness) failedCheck(ctx context.Context) string {
	r.turn <- struct{}{}
	defer func() { <-r.turn }()
	if r.ran.IsZero() || time.Since(r.ran) >= readinessAge {
		// The answer is for the other probes too, so the run does not end
		// with this one.
		r.failed = r.run(context.WithoutCancel(ctx))
		r.ran = time.Now()
	}
	return r.failed
}

func (r *readiness) run(ctx context.Context) string {
	ctx, cancel := context.WithTimeout(ctx, readinessTimeout)
	defer cancel()
	for _, c := range r.checks {
		if err := c.Run(ctx); err != nil {
			r.logger.WarnContext(ctx, "readiness check failed",
				slog.String("request_id", RequestID(ctx)),
				slog.String("check", c.Name),
				slog.Any("error", err),
			)
			return c.Name
		}
	}
	return ""
}
