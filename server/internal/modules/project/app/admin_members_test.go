package app_test

import (
	"context"
	"errors"
	"testing"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/project/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// The same administrator can make the native REST addition. Under
// delegation a changed restoration must also pass the role-change rule.
func TestDelegatedProjectRestoration(t *testing.T) {
	for _, tt := range []struct {
		name          string
		person        uuid.UUID
		role          shared.Role
		deny, missing bool
	}{
		{"no escalation", dave, shared.RoleAdmin, true, false},
		{"same role", dave, shared.RoleMember, false, false},
		{"first membership", hank, shared.RoleAdmin, false, false},
		{"workspace guest", ivy, shared.RoleMember, true, false},
		{"missing guard", dave, shared.RoleMember, true, true},
	} {
		t.Run(tt.name, func(t *testing.T) {
			uc, f := newAdd()
			ctx := shared.WithActor(t.Context(), shared.Actor{UserID: bob, GrantID: uuid.NewV7()})
			calls := 0
			if !tt.missing {
				ctx = shared.WithDelegatedChange(ctx, func(context.Context) error {
					calls++
					if f.store.projects[webID].members[tt.person].Active {
						t.Fatal("guard ran after write")
					}
					return nil
				})
			}
			_, err := uc.Execute(ctx, webID, []domain.NewMember{{MemberID: tt.person, Role: tt.role}})
			if (err != nil) != tt.deny || f.store.projects[webID].members[tt.person].Active == tt.deny || !tt.deny && calls != 1 {
				t.Fatal("wrong decision or unprotected operation", err, calls)
			}
			if tt.name == "no escalation" && !errors.Is(err, domain.ErrRoleTooHigh) {
				t.Fatal("old role not checked", err)
			}
		})
	}
}
