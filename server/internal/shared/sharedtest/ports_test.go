package sharedtest_test

import (
	"context"
	"errors"
	"fmt"
	"testing"

	"github.com/open-nerve/NerveProject/server/internal/shared/sharedtest"
)

// A use case's answer came out of its transaction as itself when it is what
// the transaction ended with, not that error wrapped, nor one of its own after
// a commit.
func TestAnswered(t *testing.T) {
	refused, broken := errors.New("refused"), errors.New("the commit failed")
	for _, tt := range []struct {
		name            string
		inside, commit  error
		answer          error
		want, committed bool
	}{
		{"what it rolled back on", refused, nil, refused, true, false},
		{"what it rolled back on, wrapped", refused, nil, fmt.Errorf("write: %w", refused), false, false},
		{"another error", refused, nil, broken, false, false},
		{"the commit's failure", nil, broken, broken, true, false},
		{"the commit's failure, wrapped", nil, broken, fmt.Errorf("write: %w", broken), false, false},
		{"what it rolled back on, before a commit that would fail", refused, broken, refused, false, false},
		{"an error of its own after a commit", nil, nil, refused, false, true},
	} {
		t.Run(tt.name, func(t *testing.T) {
			tx := sharedtest.Tx{CommitErr: tt.commit}
			err := tx.WithinTx(context.Background(), func(context.Context) error { return tt.inside })
			if got := tx.Answered(tt.answer); got != tt.want || (err == nil) != tt.committed {
				t.Errorf("a transaction that ended with %v: Answered(%v) = %t, want %t", err, tt.answer, got, tt.want)
			}
		})
	}
}
