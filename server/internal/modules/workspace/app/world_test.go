package app_test

import (
	"context"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/workspace/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/workspace/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// The people, workspaces, memberships and invitations of this package's tests. A test that needs one unlike them
// makes its own.

// carol's account is deactivated. dave, erin and frank are invitees: frank was never a member.
var (
	alice = app.AccountState{ID: uuid.NewV7(), Email: "alice@corp.com", Active: true}
	bob   = app.AccountState{ID: uuid.NewV7(), Email: "bob@corp.com", Active: true}
	carol = app.AccountState{ID: uuid.NewV7(), Email: "carol@corp.com", Active: false}
	dave  = app.AccountState{ID: uuid.NewV7(), Email: "dave@corp.com", Active: true}
	erin  = app.AccountState{ID: uuid.NewV7(), Email: "erin@corp.com", Active: true}
	frank = app.AccountState{ID: uuid.NewV7(), Email: "frank@corp.com", Active: true}
)

var (
	acme = domain.Workspace{ID: uuid.NewV7(), Name: "Acme", Slug: "acme", Timezone: "UTC", TotalMembers: 3, CreatedAt: now, UpdatedAt: now}
	beta = domain.Workspace{ID: uuid.NewV7(), Name: "Beta", Slug: "beta", Timezone: "UTC", TotalMembers: 1, CreatedAt: now, UpdatedAt: now}
)

// The members: carol's membership of acme has ended, and so has erin's, an admin's.
var (
	aliceInAcme = domain.Membership{ID: uuid.NewV7(), WorkspaceID: acme.ID, MemberID: alice.ID, Role: shared.RoleAdmin, IsActive: true, CreatedAt: now}
	bobInAcme   = domain.Membership{ID: uuid.NewV7(), WorkspaceID: acme.ID, MemberID: bob.ID, Role: shared.RoleMember, IsActive: true,
		CreatedAt: now.Add(time.Minute)}
	carolInAcme = domain.Membership{ID: uuid.NewV7(), WorkspaceID: acme.ID, MemberID: carol.ID, Role: shared.RoleGuest, CreatedAt: now.Add(time.Hour)}
	bobInBeta   = domain.Membership{ID: uuid.NewV7(), WorkspaceID: beta.ID, MemberID: bob.ID, Role: shared.RoleGuest, IsActive: true, CreatedAt: now}
	erinInAcme  = domain.Membership{ID: uuid.NewV7(), WorkspaceID: acme.ID, MemberID: erin.ID, Role: shared.RoleAdmin, CreatedAt: now}
)

// profiles are the members' public profiles, in no order of theirs.
var profiles = []app.PublicProfile{
	{ID: carol.ID, Email: carol.Email, DisplayName: "carol"},
	{ID: alice.ID, Email: alice.Email, FirstName: "Alice", LastName: "Liddell", DisplayName: "al"},
	{ID: bob.ID, Email: bob.Email, DisplayName: "bob"},
}

// The invitations: carol's to acme pending, dave's declined, erin's to beta. frankToAcme is the one the refusals of an
// answer are of, unless a case names another.
var (
	declined    = now.Add(time.Hour)
	carolToAcme = domain.Invitation{ID: uuid.NewV7(), WorkspaceID: acme.ID, Email: "carol@corp.com", Role: shared.RoleMember, CreatedAt: now,
		CreatedByID: &alice.ID}
	daveToAcme = domain.Invitation{ID: uuid.NewV7(), WorkspaceID: acme.ID, Email: "dave@corp.com", Role: shared.RoleGuest, RespondedAt: &declined,
		CreatedAt: now}
	erinToBeta = domain.Invitation{ID: uuid.NewV7(), WorkspaceID: beta.ID, Email: "erin@corp.com", Role: shared.RoleAdmin, CreatedAt: now,
		CreatedByID: &bob.ID}
	frankToAcme = invitationTo(frank, acme, shared.RoleMember)
)

// invitationTo is a pending invitation of user's address to w as role.
func invitationTo(user app.AccountState, w domain.Workspace, role shared.Role) domain.Invitation {
	return domain.Invitation{ID: uuid.NewV7(), WorkspaceID: w.ID, Email: user.Email, Role: role, CreatedAt: now, CreatedByID: &alice.ID}
}

func as(user app.AccountState) context.Context {
	return shared.WithActor(context.Background(), shared.Actor{UserID: user.ID})
}

// session is the caller's session: the credential CallerLock checks.
var session = uuid.NewV7()

// withSession is user as the caller, signed in with session.
func withSession(user app.AccountState) context.Context {
	return shared.WithActor(context.Background(), shared.Actor{UserID: user.ID, SessionID: session})
}
