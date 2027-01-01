package shared_test

import (
	"context"
	"errors"
	"testing"

	"github.com/open-nerve/NerveProject/server/internal/shared"
)

func TestDelegatedChangeIsScopedToTheNativeCall(t *testing.T) {
	t.Parallel()
	ctx := t.Context()
	denied := errors.New("denied")
	changed := shared.WithDelegatedChange(ctx, func(context.Context) error { return denied })
	if !errors.Is(shared.ProtectDelegatedChange(changed), denied) || shared.ProtectDelegatedChange(ctx) != nil {
		t.Fatal("lost or propagated guard")
	}
}
