package app_test

import (
	"context"
	"errors"
	"testing"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/project/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/project/domain"

	"github.com/open-nerve/NerveProject/server/internal/shared/sharedtest"
)

// coverReader signs each cover it is asked for but unreadable's (signedFor),
// inside a transaction only; err fails it.
type coverReader struct {
	unreadable uuid.UUID
	err        error
}

func (r coverReader) ReadProjectImages(ctx context.Context, viewer uuid.UUID, refs []app.ProjectImageReference) (map[uuid.UUID]app.ImageURL, error) {
	if !sharedtest.InTx(ctx) {
		return nil, errors.New("image read escaped transaction")
	}
	if r.err != nil {
		return nil, r.err
	}
	out := map[uuid.UUID]app.ImageURL{}
	for _, ref := range refs {
		if ref.CoverImageAssetID != nil && *ref.CoverImageAssetID != r.unreadable {
			out[*ref.CoverImageAssetID] = app.ImageURL{URL: signedFor(*ref.CoverImageAssetID, viewer)}
		}
	}
	return out, nil
}

// signedFor is coverReader's URL of the image, shown to viewer.
func signedFor(image, viewer uuid.UUID) string {
	return "signed " + image.String() + " for " + viewer.String()
}

// Each project carries its own cover, signed for the caller, null when it has
// none or one that may not be read, in the list's order: by name, not by id.
func TestProjectImagesFollowTheList(t *testing.T) {
	one, two, gone := uuid.NewV7(), uuid.NewV7(), uuid.NewV7()
	list := []domain.Project{
		{ID: uuid.MustParse("00000000-0000-4000-8000-000000000003"), WorkspaceID: acme.ID, Name: "A", CoverImageAssetID: &two},
		{ID: uuid.MustParse("00000000-0000-4000-8000-000000000001"), WorkspaceID: acme.ID, Name: "B"},
		{ID: uuid.MustParse("00000000-0000-4000-8000-000000000004"), WorkspaceID: acme.ID, Name: "C", CoverImageAssetID: &gone},
		{ID: uuid.MustParse("00000000-0000-4000-8000-000000000002"), WorkspaceID: acme.ID, Name: "D", CoverImageAssetID: &one},
	}
	_, workspaces, projects, auth := newList()
	projects.list = list
	uc := app.NewListProjects(app.ListProjectsDeps{Workspaces: workspaces, Projects: projects, Auth: auth, Caller: callerCheck{log: projects.log},
		Images: coverReader{unreadable: gone}, ReadTx: &sharedtest.Tx{}, Clock: sharedtest.Clock{At: clockNow}})
	got, err := uc.Execute(as(alice), "acme", false)
	if err != nil || len(got) != len(list) {
		t.Fatal(got, err)
	}
	for i, want := range []string{signedFor(two, alice), "", "", signedFor(one, alice)} {
		url := ""
		if got[i].CoverImage != nil {
			url = got[i].CoverImage.URL
		}
		if got[i].ID != list[i].ID || url != want {
			t.Errorf("project %d = %s with cover %q; want %s with %q", i, got[i].Name, url, list[i].Name, want)
		}
	}
}

// A read that fails at any step answers the failure as itself, and no
// project: the caller's credential refused, which stops it before it reads
// one; the read; the signing; the transaction's end.
func TestProjectImageReadErrors(t *testing.T) {
	for _, stage := range []string{"caller", "read", "signer", "commit"} {
		t.Run(stage, func(t *testing.T) {
			_, workspaces, lister, auth := newList()
			log := lister.log
			reader := &fakeReader{log: log, projects: map[uuid.UUID]domain.Project{webID: lister.list[0]}}
			caller, images, tx := callerCheck{log: log}, coverReader{}, &sharedtest.Tx{}
			switch stage {
			case "caller":
				caller.err = errDisk
			case "read":
				reader.err, lister.err = errDisk, errDisk
			case "signer":
				images.err = errDisk
			case "commit":
				tx.CommitErr = errDisk
			}
			list, err := app.NewListProjects(app.ListProjectsDeps{Workspaces: workspaces, Projects: lister, Auth: auth, Caller: caller, Images: images,
				ReadTx: tx, Clock: sharedtest.Clock{At: clockNow}}).Execute(as(alice), "acme", false)
			if !errors.Is(err, errDisk) || list != nil {
				t.Error("the list: a partial collection or another error", list, err)
			}
			one, err := app.NewGetProject(app.GetProjectDeps{Projects: reader, Auth: auth, Caller: caller, Images: images,
				ReadTx: tx, Clock: sharedtest.Clock{At: clockNow}}).Execute(as(alice), webID)
			if !errors.Is(err, errDisk) || one.ID != uuid.Nil() {
				t.Error("the project: a partial reply or another error", one, err)
			}
			if stage == "caller" { // the checks alone, one of each read
				sharedtest.WantStoppedAt(t, log.calls, "CheckCaller", "CheckCaller")
				sharedtest.WantNone(t, log.calls, "WorkspaceBySlug", "Authorize", "ListProjects", "GetProject")
			}
		})
	}
}
