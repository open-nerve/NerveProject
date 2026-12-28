package usecase

import (
	"context"

	"github.com/open-nerve/NerveProject/server/internal/shared/sharedtest"
)

type log struct{ calls []string }

func (l *log) add(call string) error {
	l.calls = append(l.calls, call)
	return nil
}

type fakes struct{ log *log }

func (f fakes) Enter(context.Context) error { return f.log.add("Enter web") }

func (f fakes) Now() int {
	_ = f.log.add("Answers.Now")
	return 0
}

func (f fakes) WithinTx(ctx context.Context, fn func(ctx context.Context) error) error {
	_ = f.log.add("Begin")
	return fn(ctx)
}

func (f fakes) LockMany(context.Context) error { return f.log.add("LockMany web") }

// Renamed logs the name its port's method had.
func (f fakes) Renamed(context.Context) error { return f.log.add("Before") }

func (fakes) Silent(context.Context) error { return nil }

// Forgotten is of no port any more.
func (f fakes) Forgotten(context.Context) error { return f.log.add("Forgotten") }

// decides is the shared fake of the authorizer; the one of the clock is not
// among this package's.
type decides struct{ *sharedtest.Authorizer }

func (decides) Authorize(context.Context) error { return nil }

var _ = use(context.Background(), fakes{&log{}}, fakes{&log{}}, decides{}, fakes{&log{}}, fakes{&log{}})
