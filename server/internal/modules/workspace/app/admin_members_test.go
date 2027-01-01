package app_test

import (
	"context"
	"errors"
	"testing"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/workspace/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
	"github.com/open-nerve/NerveProject/server/internal/shared/sharedtest"
)

func TestDelegatedMemberWritesFailClosed(t *testing.T) {
	for _, tc := range []struct {
		name string
		run  func(context.Context) error
	}{
		{"role", func(ctx context.Context) error {
			u, _, _ := newUpdateMember()
			_, err := u.Execute(ctx, bobInAcme.ID, shared.RoleGuest)
			return err
		}},
		{"remove", func(ctx context.Context) error { u, _, _ := newRemoveMember(); return u.Execute(ctx, bobInAcme.ID) }},
		{"invite", func(ctx context.Context) error {
			u := newInvitations().create(sharedtest.Clock{At: clockNow})
			_, err := u.Execute(ctx, "acme", []domain.NewInvitation{{Email: "tester@example.test", Role: shared.RoleGuest}})
			return err
		}},
		{"update", func(ctx context.Context) error {
			_, err := newInvitations().update().Execute(ctx, carolToAcme.ID, shared.RoleGuest)
			return err
		}},
		{"revoke", func(ctx context.Context) error { return newInvitations().delete().Execute(ctx, carolToAcme.ID) }},
	} {
		t.Run(tc.name, func(t *testing.T) {
			ctx := shared.WithActor(t.Context(), shared.Actor{UserID: alice.ID, GrantID: uuid.NewV7()})
			if err := tc.run(ctx); !errors.Is(err, shared.ErrNotVisible) {
				t.Error("no protection", err)
			}
			sentinel := errors.New("authorization changed")
			calls := 0
			protected := shared.WithDelegatedChange(ctx, func(context.Context) error { calls++; return sentinel })
			if !errors.Is(tc.run(protected), sentinel) || calls != 1 {
				t.Error("must reach the authority check once", calls)
			}
		})
	}
}
