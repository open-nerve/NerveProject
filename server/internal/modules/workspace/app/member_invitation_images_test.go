package app_test

import (
	"context"
	"errors"
	"maps"
	"slices"
	"testing"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/workspace/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/workspace/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
	"github.com/open-nerve/NerveProject/server/internal/shared/sharedtest"
)

// unreadable is an image that no reader of images may sign.
var unreadable = uuid.NewV7()

// addressOf is the image's signed address, empty for none.
func addressOf(image *domain.ImageURL) string {
	if image == nil {
		return ""
	}
	return image.URL
}

func TestInvitationImageReadErrors(t *testing.T) {
	for _, stage := range []string{"no invitation", "read failed", "signer", "commit"} {
		t.Run(stage, func(t *testing.T) {
			f := newInvitations()
			failure := errors.New("preview dependency failed")
			images := &workspaceImageReader{}
			want := failure
			switch stage {
			case "no invitation":
				f.invitations.invitations, want = nil, domain.ErrInvitationNotFound
			case "read failed":
				f.invitations.readErr = failure
			case "signer":
				images.err = failure
			case "commit":
				f.tx.CommitErr = failure
			}
			uc := app.NewGetWorkspaceInvitation(app.GetInvitationDeps{Invitations: f.invitations, Images: images, ReadTx: f.tx, MAC: f.mac})
			got, err := uc.Execute(context.Background(), carolToAcme.ID, tokenOf(f.mac, carolToAcme.ID))
			if !errors.Is(err, want) || got != (domain.InvitationPreview{}) || !f.tx.Answered(err) {
				t.Fatal("partial or misclassified preview", got, err, want)
			}
		})
	}
}

// The preview carries its own workspace's logo, signed for the invitation,
// which has no caller; null when the workspace has none or one that may not be
// read.
func TestInvitationPreviewShowsItsWorkspacesLogo(t *testing.T) {
	ofAcme, ofBeta := uuid.NewV7(), uuid.NewV7()
	for _, tt := range []struct {
		name string
		inv  domain.Invitation
		logo *uuid.UUID // the workspace's
		want string
	}{
		{"acme's", carolToAcme, &ofAcme, signedFor(ofAcme, carolToAcme.ID)},
		{"beta's", erinToBeta, &ofBeta, signedFor(ofBeta, erinToBeta.ID)},
		{"none", carolToAcme, nil, ""},
		{"one that may not be read", carolToAcme, &unreadable, ""},
	} {
		t.Run(tt.name, func(t *testing.T) {
			f := newInvitations()
			for i := range f.invitations.workspaces {
				if f.invitations.workspaces[i].ID == tt.inv.WorkspaceID {
					f.invitations.workspaces[i].LogoAssetID = tt.logo
				}
			}
			uc := app.NewGetWorkspaceInvitation(app.GetInvitationDeps{Invitations: f.invitations, Images: &workspaceImageReader{unreadable: unreadable}, ReadTx: f.tx, MAC: f.mac})
			got, err := uc.Execute(context.Background(), tt.inv.ID, tokenOf(f.mac, tt.inv.ID))
			if err != nil || got.LogoAssetID != tt.logo || addressOf(got.Logo) != tt.want {
				t.Errorf("previewed %+v with the logo %q, %v; want %q", got, addressOf(got.Logo), err, tt.want)
			}
		})
	}
}

// memberImageReader signs each avatar it is asked for but unreadable
// (signedFor), inside a transaction only; err fails it.
type memberImageReader struct{ err error }

func (r memberImageReader) ReadMemberAvatars(ctx context.Context, viewer uuid.UUID, refs []app.MemberAvatarReference) (map[uuid.UUID]app.ImageURL, error) {
	if !sharedtest.InTx(ctx) {
		return nil, errors.New("member avatars escaped transaction")
	}
	if r.err != nil {
		return nil, r.err
	}
	out := map[uuid.UUID]app.ImageURL{}
	for _, ref := range refs {
		if ref.AssetID != nil && *ref.AssetID != unreadable {
			out[*ref.AssetID] = app.ImageURL{URL: signedFor(*ref.AssetID, viewer)}
		}
	}
	return out, nil
}

// Each member carries his own avatar, signed for the caller who reads of him,
// null when he has none or one that may not be read: in the list, and in the
// answer to a change of his role.
func TestMembersCarryTheirAvatars(t *testing.T) {
	alices, bobs := uuid.NewV7(), uuid.NewV7()
	withAvatars := func(f *membersFixture) {
		f.profiles.profiles = slices.Clone(profiles)
		for i, avatar := range map[uuid.UUID]*uuid.UUID{alice.ID: &alices, bob.ID: &bobs, carol.ID: &unreadable} {
			n := slices.IndexFunc(f.profiles.profiles, func(p app.PublicProfile) bool { return p.ID == i })
			f.profiles.profiles[n].AvatarAssetID = avatar
		}
	}
	f := newMembers()
	withAvatars(f)
	list, err := app.NewListWorkspaceMembers(app.ListMembersDeps{Members: f.workspaces, Profiles: f.profiles, Auth: f.auth, Caller: &fakeCallerCheck{log: f.log}, Images: memberImageReader{}, ReadTx: &sharedtest.Tx{}, Clock: sharedtest.Clock{At: now}}).
		Execute(as(bob), "acme")
	got := map[uuid.UUID]string{}
	for _, m := range list {
		got[m.User.ID] = addressOf(m.User.Avatar)
	}
	if want := map[uuid.UUID]string{alice.ID: signedFor(alices, bob.ID), bob.ID: signedFor(bobs, bob.ID), carol.ID: ""}; err != nil || !maps.Equal(got, want) {
		t.Errorf("the list's avatars are %q, %v; want %q", got, err, want)
	}

	f = newMembers()
	withAvatars(f)
	updated, err := app.NewUpdateWorkspaceMember(app.UpdateMemberDeps{Members: f.workspaces, Projects: f.projects, Profiles: f.profiles, Auth: f.auth, Tx: &sharedtest.Tx{}, Clock: sharedtest.Clock{At: clockNow},
		Caller: &fakeCallerLock{log: f.log}, Images: memberImageReader{}}).Execute(as(alice), bobInAcme.ID, shared.RoleGuest)
	if want := signedFor(bobs, alice.ID); err != nil || addressOf(updated.User.Avatar) != want {
		t.Errorf("the changed member's avatar is %q, %v; want %q", addressOf(updated.User.Avatar), err, want)
	}
}

func TestMemberAvatarReadErrors(t *testing.T) {
	for _, stage := range []string{"caller", "signer", "commit"} {
		t.Run(stage, func(t *testing.T) {
			f := newMembers()
			failure := errors.New("avatar dependency failed")
			caller, images, tx := &fakeCallerCheck{log: f.log}, memberImageReader{}, &sharedtest.Tx{Log: &f.log.calls}
			switch stage {
			case "caller":
				caller.err = failure
			case "signer":
				images.err = failure
			case "commit":
				tx.CommitErr = failure
			}
			uc := app.NewListWorkspaceMembers(app.ListMembersDeps{Members: f.workspaces, Profiles: f.profiles, Auth: f.auth, Caller: caller, Images: images, ReadTx: tx, Clock: sharedtest.Clock{At: now}})
			got, err := uc.Execute(as(alice), "acme")
			if err != failure || got != nil || !tx.Answered(err) {
				t.Fatal("partial or misclassified member collection", got, err)
			}
			if stage == "caller" {
				lockPath.WantGotTo(t, f.log.calls, "Begin", "CheckCaller")
			}
		})
	}
}
