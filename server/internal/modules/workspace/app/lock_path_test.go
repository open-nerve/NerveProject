package app_test

import (
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/workspace/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/workspace/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
	"github.com/open-nerve/NerveProject/server/internal/shared/sharedtest"
)

// The steps of the writes that take one of the module's shared lock paths
// (lock.go, invitation_lock.go, respond_invitation.go), as their own tests name
// them: the transaction, the workspace's lock, the decision. What else a path
// reads and locks, and in what order, is lock_test.go's.

// lockPath are the calls of those paths in a write's transaction.
var lockPath = sharedtest.LockPath{"LockWorkspaceBySlug", "ShareWorkspaceBySlug", "LockWorkspace", "ShareWorkspace", "MemberByID", "InvitationByID",
	"LockInvitation", "ShareAccount", "LockCallerAccount", "Authorize"}

// How far a write got that its lock path refused, or that refuses what the
// path read, before a call of its own after it (lockPath.WantGotTo):
// underTheLock, of a write that begins with the path; underHisLock, of one that
// locks its caller's credential first.
var (
	underTheLock = []string{sharedtest.UnderTheLock}
	underHisLock = []string{"LockCaller", sharedtest.UnderTheLock}
)

// lockedDecision are the steps of a write by user on w up to its decision on
// action: in its transaction the workspace's lock, by its slug, then the
// decision.
func lockedDecision(user app.AccountState, w domain.Workspace, lock string, action shared.Action) []string {
	return []string{"Begin", lock + " " + w.Slug, decision(user, w.ID, action)}
}

// lockedMember are the steps of a write by user on the membership m up to its
// decision on action, under the lock of m's workspace.
func lockedMember(user app.AccountState, m domain.Membership, action shared.Action) []string {
	return []string{"Begin", "LockWorkspace " + m.WorkspaceID.String(), decision(user, m.WorkspaceID, action)}
}

// lockedInvitation are the steps of a write by user on the invitation inv up to
// its decision on action, under the locks of inv's workspace, FOR SHARE, and of
// inv.
func lockedInvitation(user app.AccountState, inv domain.Invitation, action shared.Action) []string {
	return []string{"Begin", "ShareWorkspace " + inv.WorkspaceID.String(), "LockInvitation " + inv.ID.String(), decision(user, inv.WorkspaceID, action)}
}

// decision is user's decision on action in the workspace.
func decision(user app.AccountState, workspace uuid.UUID, action shared.Action) string {
	return "Authorize " + user.ID.String() + " " + string(action) + " on " + workspace.String() + "/" + uuid.Nil().String()
}

// accepting and declining are the steps of user's answer to inv up to its
// writes: the token; in the transaction his account's lock, his credential's
// too when he accepts, the workspace's and the invitation's.
func accepting(user app.AccountState, inv domain.Invitation) []string {
	return []string{"Verify " + inv.ID.String(), "Begin", callerAccountCall(user), "LockWorkspace " + inv.WorkspaceID.String(), "LockInvitation " + inv.ID.String()}
}

func declining(user app.AccountState, inv domain.Invitation) []string {
	return []string{"Verify " + inv.ID.String(), "Begin", "ShareAccount " + user.ID.String(), "ShareWorkspace " + inv.WorkspaceID.String(), "LockInvitation " + inv.ID.String()}
}

// afterHisCredential is steps, a write's, with the lock of user's credential
// first in its transaction.
func afterHisCredential(user app.AccountState, steps []string) []string {
	var out []string
	for _, step := range steps {
		out = append(out, step)
		if step == "Begin" {
			out = append(out, callerImageCall(user))
		}
	}
	return out
}
