package app

import (
	"context"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/navigation/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

type ViewChange struct {
	Action, Slug           string
	Project, Workspace, ID uuid.UUID
	Create                 domain.NewView
	Patch                  domain.Patch
}

// CheckView resolves the container and applies the same visibility, ownership
// and list-vocabulary decisions as the native commands. Existing conditions
// remain part of the revision even when only the name is being edited.
func (d ViewWriteDeps) CheckView(ctx context.Context, c ViewChange) (domain.View, bool, error) {
	actor, err := shared.RequireActor(ctx)
	if err != nil {
		return domain.View{}, false, err
	}
	n := viewsNamed{slug: c.Slug}
	verb := domain.Create
	if c.ID != uuid.Nil() {
		n = viewsNamed{view: &c.ID}
		switch c.Action {
		case "update":
			verb = domain.Update
		case "delete":
			verb = domain.Delete
		default:
			return domain.View{}, false, shared.ErrNotVisible
		}
	} else if c.Project != uuid.Nil() {
		n = viewsNamed{project: &c.Project}
	}
	h, err := d.Locks.find(ctx, n)
	if err != nil {
		return domain.View{}, false, err
	}
	h, err = decide(ctx, d.Locks.auth, actor, verb, h, n.notFound())
	if err != nil {
		return domain.View{}, false, err
	}
	if h.workspaceID != c.Workspace || (h.projectID == nil) != (c.Project == uuid.Nil()) || h.projectID != nil && *h.projectID != c.Project {
		return domain.View{}, false, shared.ErrNotVisible
	}
	switch verb {
	case domain.Create:
		_, err := d.Words.checkNewView(h.kind(), c.Create)
		return domain.View{}, true, err
	case domain.Update:
		p, err := d.Words.checkPatch(h.kind(), c.Patch)
		if err != nil {
			return domain.View{}, false, err
		}
		_, changed := p.Apply(h.view.Content)
		return *h.view, changed, nil
	default:
		return *h.view, true, nil
	}
}
