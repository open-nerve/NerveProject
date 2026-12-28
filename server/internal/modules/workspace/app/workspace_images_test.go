package app_test

import (
	"context"
	"errors"
	"slices"
	"testing"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/workspace/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/workspace/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
	"github.com/open-nerve/NerveProject/server/internal/shared/sharedtest"
)

// workspaceImageReader signs each logo it is asked for but unreadable's
// (signedFor), inside a transaction only; err fails it.
type workspaceImageReader struct {
	unreadable uuid.UUID
	err        error
}

func (r *workspaceImageReader) ReadWorkspaceImages(ctx context.Context, viewer uuid.UUID, refs []app.WorkspaceImageReference) (map[uuid.UUID]app.ImageURL, error) {
	if !sharedtest.InTx(ctx) {
		return nil, errors.New("image read escaped transaction")
	}
	if r.err != nil {
		return nil, r.err
	}
	out := map[uuid.UUID]app.ImageURL{}
	for _, ref := range refs {
		if ref.LogoAssetID != nil && *ref.LogoAssetID != r.unreadable {
			out[*ref.LogoAssetID] = app.ImageURL{URL: signedFor(*ref.LogoAssetID, viewer)}
		}
	}
	return out, nil
}

// signedFor is workspaceImageReader's URL of the image, shown to viewer.
func signedFor(image, viewer uuid.UUID) string {
	return "signed " + image.String() + " for " + viewer.String()
}

// Each workspace carries its own logo, signed for the caller, null when it
// has none or one that may not be read, in the list's order: by name, not by
// id.
func TestWorkspaceImagesFollowTheList(t *testing.T) {
	one, two, gone := uuid.NewV7(), uuid.NewV7(), uuid.NewV7()
	list := []domain.Workspace{
		{ID: uuid.MustParse("00000000-0000-4000-8000-000000000003"), Name: "A", LogoAssetID: &two},
		{ID: uuid.MustParse("00000000-0000-4000-8000-000000000001"), Name: "B"},
		{ID: uuid.MustParse("00000000-0000-4000-8000-000000000004"), Name: "C", LogoAssetID: &gone},
		{ID: uuid.MustParse("00000000-0000-4000-8000-000000000002"), Name: "D", LogoAssetID: &one},
	}
	f := &fakeWorkspaces{log: &callLog{}, lists: map[uuid.UUID][]domain.Workspace{alice.ID: list}}
	uc := app.NewListWorkspaces(app.ListWorkspacesDeps{Workspaces: f, Caller: &fakeCallerCheck{log: f.log}, Images: &workspaceImageReader{unreadable: gone}, ReadTx: &sharedtest.Tx{Log: &f.log.calls}, Clock: sharedtest.Clock{At: clockNow}})
	got, err := uc.Execute(as(alice))
	if err != nil || len(got) != len(list) {
		t.Fatal(got, err)
	}
	for i, want := range []string{signedFor(two, alice.ID), "", "", signedFor(one, alice.ID)} {
		url := addressOf(got[i].Logo)
		if got[i].ID != list[i].ID || url != want {
			t.Errorf("workspace %d = %s with logo %q; want %s with %q", i, got[i].Name, url, list[i].Name, want)
		}
	}
}

// A read that fails at any step answers the failure as itself, and no
// workspace: the caller's credential refused, which stops it before it reads
// one; the read; the signing; the transaction's end.
func TestWorkspaceImagesReadErrors(t *testing.T) {
	failure := errors.New("image dependency failed")
	for _, stage := range []string{"caller", "read", "signer", "commit"} {
		t.Run(stage, func(t *testing.T) {
			f := &fakeWorkspaces{log: &callLog{}, workspaces: []domain.Workspace{acme}, lists: map[uuid.UUID][]domain.Workspace{alice.ID: {acme}}}
			auth := &sharedtest.Authorizer{Log: &f.log.calls, Grants: map[sharedtest.Who]shared.Grant{{alice.ID, acme.ID}: {WorkspaceRole: shared.RoleAdmin}}}
			caller, images, tx := &fakeCallerCheck{log: f.log}, &workspaceImageReader{}, &sharedtest.Tx{Log: &f.log.calls}
			switch stage {
			case "caller":
				caller.err = failure
			case "read":
				f.listErrs, f.slugErrs = map[uuid.UUID]error{alice.ID: failure}, map[string]error{"acme": failure}
			case "signer":
				images.err = failure
			case "commit":
				tx.CommitErr = failure
			}
			list, err := app.NewListWorkspaces(app.ListWorkspacesDeps{Workspaces: f, Caller: caller, Images: images, ReadTx: tx, Clock: sharedtest.Clock{At: clockNow}}).Execute(as(alice))
			if !errors.Is(err, failure) || list != nil {
				t.Error("the list: a partial collection or another error", list, err)
			}
			one, err := app.NewGetWorkspace(app.GetWorkspaceDeps{Workspaces: f, Auth: auth, Caller: caller, Images: images, ReadTx: tx, Clock: sharedtest.Clock{At: clockNow}}).Execute(as(alice), "acme")
			if !errors.Is(err, failure) || one != (domain.Workspace{}) {
				t.Error("the workspace: a partial reply or another error", one, err)
			}
			if want := []string{"Begin", callerCheckCall(alice), "Begin", callerCheckCall(alice)}; stage == "caller" && !slices.Equal(f.log.calls, want) {
				t.Errorf("calls = %q after the credential was refused, want %q", f.log.calls, want)
			}
		})
	}
}
