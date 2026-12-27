package jobs

import (
	"context"
	"log/slog"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/riverqueue/river"

	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
)

// River's INFO alone changes, whatever logger was derived for it: it goes out
// as DEBUG, and so not at all at the default level. Its own DEBUG, its
// warnings and its errors stay what they are.
func TestRiverLogPassesInfoOnAsDebug(t *testing.T) {
	for level, want := range map[slog.Level]string{
		slog.LevelDebug: "level=DEBUG msg=a\nlevel=DEBUG msg=b\nlevel=WARN msg=c\nlevel=ERROR msg=d\nlevel=DEBUG msg=e client=1\nlevel=DEBUG msg=f job.id=2\n",
		slog.LevelInfo:  "level=WARN msg=c\nlevel=ERROR msg=d\n",
	} {
		var out strings.Builder
		logger := slog.New(riverLog{slog.NewTextHandler(&out, &slog.HandlerOptions{Level: level, ReplaceAttr: func(_ []string, a slog.Attr) slog.Attr {
			if a.Key == slog.TimeKey {
				return slog.Attr{}
			}
			return a
		}})})
		logger.Debug("a")
		logger.Info("b")
		logger.Warn("c")
		logger.Error("d")
		logger.With("client", 1).Info("e")
		logger.WithGroup("job").Info("f", "id", 2)
		if out.String() != want {
			t.Errorf("at %s logged\n%swant\n%s", level, out.String(), want)
		}
	}
}

// A runner with nothing to do but its periodic jobs has a line of River's all
// the same, every few seconds: how many jobs have run. At the default level
// the log holds the runner's own news alone; at debug River's is there too.
func TestAnIdleRunnerLogsItsOwnNewsAlone(t *testing.T) {
	t.Parallel()
	var info, debug logBuffer
	cfg := runnerConfig()
	cfg.Logger = slog.New(slog.NewMultiHandler(slog.NewTextHandler(&info, nil), slog.NewTextHandler(&debug, &slog.HandlerOptions{Level: slog.LevelDebug})))
	r, err := New(newPool(t, pgtest.NewDatabase(t)), cfg, []Job{probeJob(time.Second, func(context.Context, *river.Job[probeArgs]) error { return nil })}, river.NewWorkers())
	if err != nil {
		t.Fatal(err)
	}
	start(t, r, context.Background())
	// River v0.47.0's lines; on a River upgrade, check their wording here.
	debug.waitFor(t, `level=DEBUG msg="River client started"`, 15*time.Second)
	debug.waitFor(t, `level=DEBUG msg="producer: Producer job counts"`, 15*time.Second)
	if err := stop(t, r, context.Background(), 5*time.Second); err != nil {
		t.Fatal(err)
	}
	var news []string
	for line := range strings.Lines(info.String()) {
		if _, said, ok := strings.Cut(strings.TrimSpace(line), "level=INFO msg="); ok {
			news = append(news, said)
		}
	}
	if want := []string{`"jobs started" shutdown_timeout=1s`, `"jobs stopped"`}; !slices.Equal(news, want) {
		t.Errorf("at the default level the news is %q, want %q; the log:\n%s", news, want, info.String())
	}
}
