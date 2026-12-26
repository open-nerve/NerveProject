package jobs

import (
	"context"
	"log/slog"
)

// riverLog passes River's lines on to the runner's log, what River tells at
// INFO as DEBUG. That is its routine: how many jobs each queue has run, every
// few seconds even when nerve has nothing to do, and a second line on each
// failed attempt (failureLog). At the default level it would bury what
// matters, and fill the disk. What asks for a look River tells at WARN and
// ERROR, and those stay.
type riverLog struct{ slog.Handler }

func (l riverLog) Enabled(ctx context.Context, level slog.Level) bool {
	return l.Handler.Enabled(ctx, riverLevel(level))
}

func (l riverLog) Handle(ctx context.Context, r slog.Record) error {
	r.Level = riverLevel(r.Level)
	return l.Handler.Handle(ctx, r)
}

func (l riverLog) WithAttrs(attrs []slog.Attr) slog.Handler {
	return riverLog{l.Handler.WithAttrs(attrs)}
}

func (l riverLog) WithGroup(name string) slog.Handler {
	return riverLog{l.Handler.WithGroup(name)}
}

// riverLevel is the level at which a line of River's is passed on.
func riverLevel(level slog.Level) slog.Level {
	if level == slog.LevelInfo {
		return slog.LevelDebug
	}
	return level
}
