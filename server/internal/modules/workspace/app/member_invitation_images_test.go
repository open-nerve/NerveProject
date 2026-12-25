package app_test

import (
	"context"
	"errors"
	"testing"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/workspace/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/workspace/domain"
)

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
				f.tx.commitErr = failure
			}
			uc := app.NewGetWorkspaceInvitation(app.GetInvitationDeps{Invitations: f.invitations, Images: images, ReadTx: f.tx, MAC: f.mac})
			got, err := uc.Execute(context.Background(), carolToAcme.ID, tokenOf(f.mac, carolToAcme.ID))
			if !errors.Is(err, want) || got != (domain.InvitationPreview{}) || !f.tx.answered(err) {
				t.Fatal("partial or misclassified preview", got, err, want)
			}
		})
	}
}

type memberImageReader struct{ err error }

func (r memberImageReader) ReadMemberAvatars(ctx context.Context, _ uuid.UUID, _ []app.MemberAvatarReference) (map[uuid.UUID]app.ImageURL, error) {
	if ctx.Value(inTxKey{}) != true {
		return nil, errors.New("member avatars escaped transaction")
	}
	return nil, r.err
}

func TestMemberAvatarReadErrors(t *testing.T) {
	for _, stage := range []string{"caller", "signer", "commit"} {
		t.Run(stage, func(t *testing.T) {
			f := newMembers()
			failure := errors.New("avatar dependency failed")
			caller, images, tx := &fakeCallerCheck{log: f.log}, memberImageReader{}, &fakeTx{}
			switch stage {
			case "caller":
				caller.err = failure
			case "signer":
				images.err = failure
			case "commit":
				tx.commitErr = failure
			}
			uc := app.NewListWorkspaceMembers(app.ListMembersDeps{Members: f.workspaces, Profiles: f.profiles, Auth: f.auth, Caller: caller, Images: images, ReadTx: tx, Clock: clockAt{at: now}})
			got, err := uc.Execute(as(alice), "acme")
			if err != failure || got != nil || !tx.answered(err) {
				t.Fatal("partial or misclassified member collection", got, err)
			}
			if stage == "caller" && len(f.log.calls) != 1 {
				t.Errorf("calls = %q after the credential was refused, want the check alone", f.log.calls)
			}
		})
	}
}
