package app_test

import (
	"context"
	"fmt"
	"strings"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/workspace/app"
	"github.com/open-nerve/NerveProject/server/internal/shared"
	"github.com/open-nerve/NerveProject/server/internal/shared/sharedtest"
)

// Legacy no-image cases still use complete dependencies and reject unexpected
// image references. They never silently exercise a fake image success path.
type noWorkspaceImages struct{ clock app.Clock }

func (noWorkspaceImages) check(q app.LogoImageChange) error {
	if q.Current != nil || q.Next != nil {
		return fmt.Errorf("unexpected logo in no-image fixture")
	}
	return nil
}
func (n noWorkspaceImages) LockImageBindings(_ context.Context, q app.LogoImageChange) (time.Time, error) {
	if err := n.check(q); err != nil {
		return time.Time{}, err
	}
	return n.clock.Now(), nil
}
func (n noWorkspaceImages) ApplyImageBindings(_ context.Context, q app.LogoImageChange, _ time.Time) error {
	return n.check(q)
}
func (noWorkspaceImages) ReadWorkspaceImages(_ context.Context, _ uuid.UUID, refs []app.WorkspaceImageReference) (map[uuid.UUID]app.ImageURL, error) {
	for _, ref := range refs {
		if ref.LogoAssetID != nil {
			return nil, fmt.Errorf("unexpected logo in no-image fixture")
		}
	}
	return nil, nil
}
func getWorkspace(store *fakeWorkspaces, auth shared.Authorizer) *app.GetWorkspace {
	return app.NewGetWorkspace(app.GetWorkspaceDeps{Workspaces: store, Auth: auth, Caller: &fakeCallerCheck{log: store.log}, Images: noWorkspaceImages{}, ReadTx: &sharedtest.Tx{Log: &store.log.calls}, Clock: sharedtest.Clock{At: clockNow}})
}
func listWorkspaces(store *fakeWorkspaces) *app.ListWorkspaces {
	return app.NewListWorkspaces(app.ListWorkspacesDeps{Workspaces: store, Caller: &fakeCallerCheck{log: store.log}, Images: noWorkspaceImages{}, ReadTx: &sharedtest.Tx{Log: &store.log.calls}, Clock: sharedtest.Clock{At: clockNow}})
}
func updateWorkspace(store *fakeWorkspaces, auth shared.Authorizer, tx shared.TxManager, clock app.Clock) *app.UpdateWorkspace {
	return app.NewUpdateWorkspace(app.UpdateWorkspaceDeps{Workspaces: store, Auth: auth, Caller: &fakeCallerLock{log: store.log}, Images: noWorkspaceImages{}, Bindings: noWorkspaceImages{clock: clock}, Tx: tx, Clock: clock})
}
func callerImageCall(user app.AccountState) string {
	return fmt.Sprintf("LockCaller %s session %s token %s at %s", user.ID, uuid.Nil(), uuid.Nil(), clockNow.Format(time.RFC3339Nano))
}

func callerAccountCall(user app.AccountState) string {
	return strings.Replace(callerImageCall(user), "LockCaller", "LockCallerAccount", 1)
}

// fakeCallerCheck logs whose credential it is asked of, and at what moment,
// and answers err.
type fakeCallerCheck struct {
	log *callLog
	err error
}

func (f *fakeCallerCheck) CheckCaller(ctx context.Context, actor shared.Actor, now time.Time) error {
	f.log.add(ctx, "CheckCaller %s session %s token %s at %s", actor.UserID, actor.SessionID, actor.APITokenID, now.Format(time.RFC3339Nano))
	return f.err
}

// callerCheckCall is the call of a read by user: the first of its snapshot.
func callerCheckCall(user app.AccountState) string {
	return fmt.Sprintf("CheckCaller %s session %s token %s at %s", user.ID, uuid.Nil(), uuid.Nil(), clockNow.Format(time.RFC3339Nano))
}

func (noWorkspaceImages) ReadMemberAvatars(_ context.Context, _ uuid.UUID, refs []app.MemberAvatarReference) (map[uuid.UUID]app.ImageURL, error) {
	for _, ref := range refs {
		if ref.AssetID != nil {
			return nil, fmt.Errorf("unexpected avatar in no-image fixture")
		}
	}
	return nil, nil
}
func updateWorkspaceMember(store app.MemberUpdater, projects app.ProjectCascade, profiles app.MemberProfiles, auth shared.Authorizer, tx shared.TxManager, clock app.Clock, log *callLog) *app.UpdateWorkspaceMember {
	return app.NewUpdateWorkspaceMember(app.UpdateMemberDeps{Members: store, Projects: projects, Profiles: profiles, Auth: auth, Tx: tx, Clock: clock, Caller: &fakeCallerLock{log: log}, Images: noWorkspaceImages{}})
}
