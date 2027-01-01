package app_test

import (
	"errors"
	"slices"
	"testing"

	"github.com/open-nerve/NerveProject/server/internal/shared"
)

func TestProjectScopeNarrowsAuthorizerAndReadable(t *testing.T) {
	w := newWorld()
	r, _, _ := w.readable()
	auth := w.authorizer()
	caller := shared.Actor{UserID: w.member}
	chosen := []shared.ProjectGrant{{ProjectID: w.private, OwnOnly: true}}
	ctx := shared.WithProjectScope(t.Context(), w.member, w1, chosen)
	chosen[0].OwnOnly = false
	ctx = shared.WithProjectScope(ctx, w.member, w1, []shared.ProjectGrant{{ProjectID: w.private}, {ProjectID: w.viewAll}})
	grant, err := auth.Authorize(ctx, caller, "issue.read", shared.Target{WorkspaceID: w1, ProjectID: w.private})
	if err != nil || !grant.OwnOnly {
		t.Errorf("lost the saved restriction: %+v %v", grant, err)
	}
	want := []shared.ProjectGrant{{ProjectID: w.private, OwnOnly: true}}
	if got, err := r.Readable(ctx, caller, w1); err != nil || !slices.Equal(got, want) {
		t.Errorf("readable = %+v, %v", got, err)
	}
	for _, tt := range []struct {
		actor  shared.Actor
		target shared.Target
	}{
		{caller, shared.Target{WorkspaceID: w1, ProjectID: w.viewAll}},
		{caller, shared.Target{WorkspaceID: w2, ProjectID: w.other}},
		{shared.Actor{UserID: w.guest}, shared.Target{WorkspaceID: w1, ProjectID: w.private}},
	} {
		if _, err := auth.Authorize(ctx, tt.actor, "issue.read", tt.target); !errors.Is(err, shared.ErrNotVisible) {
			t.Errorf("outside scope: %v", err)
		}
	}
	guest := shared.Actor{UserID: w.adminGuest}
	ctx = shared.WithProjectScope(t.Context(), guest.UserID, w1, []shared.ProjectGrant{{ProjectID: w.private}})
	if got, err := r.Readable(ctx, guest, w1); err != nil || !slices.Equal(got, want) {
		t.Errorf("workspace admin widened project guest: %+v %v", got, err)
	}
	ctx = shared.WithProjectScope(ctx, caller.UserID, w1, chosen)
	if got, err := r.Readable(ctx, caller, w1); err != nil || len(got) != 0 {
		t.Errorf("changed principal gained projects: %+v %v", got, err)
	}
}
