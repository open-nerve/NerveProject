package sharedtest

import (
	"context"
	"fmt"
	"strings"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// The fakes below are of the ports that every module's use cases take. Each
// notes its calls in Log, the lines in which the module's own fakes note
// theirs, so that a test reads them all in one order; without a Log it notes
// nothing. A test whose fake must do more, such as roll back what was written,
// or tick, has one of its own.

// Note adds a call to log, as the assertions read it: format's first word is
// the port method's name, its arguments follow, and OutsideTx ends it unless
// ctx is that of a Tx's transaction.
func Note(ctx context.Context, log *[]string, format string, args ...any) {
	if log == nil {
		return
	}
	call := fmt.Sprintf(format, args...)
	if !InTx(ctx) {
		call += OutsideTx
	}
	*log = append(*log, call)
}

type inTx struct{}

// TxContext is ctx within a Tx's transaction.
func TxContext(ctx context.Context) context.Context { return context.WithValue(ctx, inTx{}, true) }

// InTx reports whether ctx is that of a Tx's transaction.
func InTx(ctx context.Context) bool { return ctx.Value(inTx{}) != nil }

// Tx is a transaction manager that notes the beginning of each transaction
// as "Begin". One with a Name, for a use case that opens several, or a read's
// and a write's, notes which it is and how it ended as well, "Begin write" and
// "Commit write" or "Rollback write", so that a test sees each one's end, and
// none begun within another. CommitErr is the commit's failure, fn having
// succeeded.
type Tx struct {
	Log       *[]string
	Name      string
	CommitErr error
	// Calls counts the transactions; Returned is what the last one's fn
	// returned: the error it rolled back on, nil when it went on to commit.
	Calls    int
	Returned error
}

func (x *Tx) WithinTx(ctx context.Context, fn func(ctx context.Context) error) error {
	x.Calls++
	x.note("Begin")
	x.Returned = fn(TxContext(ctx))
	end := "Commit"
	if x.Returned != nil {
		end = "Rollback"
	}
	if x.Name != "" {
		x.note(end)
	}
	if x.Returned != nil {
		return x.Returned
	}
	return x.CommitErr
}

func (x *Tx) note(what string) {
	if x.Log != nil {
		*x.Log = append(*x.Log, strings.TrimSpace(what+" "+x.Name))
	}
}

// Answered reports whether err, a use case's answer, came out of the
// transaction as itself: what fn returned, which the transaction rolled back
// on; with CommitErr, the commit's failure, fn having returned nil. A failure
// the use case carried out past a commit is neither.
func (x *Tx) Answered(err error) bool {
	if x.CommitErr != nil {
		return x.Returned == nil && err == x.CommitErr //nolint:errorlint // as itself: the value, not one that wraps it
	}
	return x.Returned != nil && err == x.Returned //nolint:errorlint // as itself: the value, not one that wraps it
}

// Clock stands at At, its nanoseconds kept, unlike clocktest's; it notes each
// reading as "Now".
type Clock struct {
	At  time.Time
	Log *[]string
}

func (c Clock) Now() time.Time {
	if c.Log != nil {
		*c.Log = append(*c.Log, "Now")
	}
	return c.At
}

// Who is an account and the workspace it is in.
type Who [2]uuid.UUID

// Authorizer answers an account in a workspace its error, or its grant, and
// shared.ErrNotVisible to one that has neither.
type Authorizer struct {
	Log    *[]string
	Grants map[Who]shared.Grant
	Errs   map[Who]error
}

// Fail makes err the answer to user in workspace.
func (a *Authorizer) Fail(user, workspace uuid.UUID, err error) {
	if a.Errs == nil {
		a.Errs = map[Who]error{}
	}
	a.Errs[Who{user, workspace}] = err
}

func (a *Authorizer) Authorize(ctx context.Context, actor shared.Actor, action shared.Action, t shared.Target) (shared.Grant, error) {
	Note(ctx, a.Log, "Authorize %s %s on %s/%s", actor.UserID, action, t.WorkspaceID, t.ProjectID)
	who := Who{actor.UserID, t.WorkspaceID}
	if err := a.Errs[who]; err != nil {
		return shared.Grant{}, err
	}
	if g, ok := a.Grants[who]; ok {
		return g, nil
	}
	return shared.Grant{}, shared.ErrNotVisible
}
