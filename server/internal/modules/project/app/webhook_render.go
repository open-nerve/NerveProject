package app

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/project/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// WebhookRenderDeps are WebhookRender's ports: the project it decides on,
// the read of an undeleted one as a reader sees it, and the Authorizer.
type WebhookRenderDeps struct {
	Rows     WebhookRows
	Projects ProjectReader
	Auth     shared.Authorizer
}

// WebhookRender reads a project for a webhook delivery as its reader, the
// webhook's owner, may read it at the attempt (M8 P2c spec 2.9, R6, R7; M8
// design 3.2, 3.6, 6.3). The reader has no credential there, and it needs
// none: beside getProject, not through it, it takes no credential lock, no
// image gate, no lock and no transaction of its own, and signs no cover
// address (withProjectImages). It reads in the transaction ctx carries,
// which the caller gives — the webhook worker's read-only snapshot
// (ReadTx) — so that the row, the decision and the full read see one
// snapshot.
type WebhookRender struct{ d WebhookRenderDeps }

// NewWebhookRender returns the render over d.
func NewWebhookRender(d WebhookRenderDeps) *WebhookRender { return &WebhookRender{d: d} }

// RenderedProject is a project as WebhookRender answers it: Seen; the
// project as GetProject reads it for the reader, for shared.RenderVisible,
// what is his in it for the mapping to leave out; nothing else otherwise, nor
// with an error (shared.Rendering): a gone project's data is its id alone.
type RenderedProject struct {
	Seen    shared.RenderSeen
	Project domain.Project
}

// Project renders the project id for reader. Undeleted, archived or not:
// project.read for shared.Actor{UserID: reader}, as getProject decides; one
// he does not see, or of a role outside the three (Forbidden), is hidden;
// else visible, read as getProject reads it. Deleted, whichever event (M8
// P2c spec R8): gone when he read it before its deletion (beforeDeletion),
// hidden otherwise. Not there, purged too: hidden, without a decision.
func (u *WebhookRender) Project(ctx context.Context, reader, id uuid.UUID) (RenderedProject, error) {
	row, found, err := u.d.Rows.WebhookProjectRow(ctx, id, reader)
	switch {
	case err != nil || !found:
		return RenderedProject{}, err
	case row.Deleted:
		seen, err := u.beforeDeletion(ctx, reader, row)
		return RenderedProject{Seen: seen}, err
	}
	_, err = u.d.Auth.Authorize(ctx, shared.Actor{UserID: reader}, domain.ActionRead, shared.Target{WorkspaceID: row.WorkspaceID, ProjectID: id})
	switch {
	case errors.Is(err, shared.ErrNotVisible) || errors.Is(err, shared.Forbidden()):
		return RenderedProject{}, nil
	case err != nil:
		return RenderedProject{}, err
	}
	p, found, err := u.d.Projects.GetProject(ctx, id, reader)
	switch {
	case err != nil:
		return RenderedProject{Seen: shared.RenderVisible}, err
	case !found:
		return RenderedProject{Seen: shared.RenderVisible}, fmt.Errorf("project %s read undeleted, then not there: not in one snapshot", id)
	}
	return RenderedProject{Seen: shared.RenderVisible, Project: p}, nil
}

// beforeDeletion decides whether reader read the deleted project of row
// before its deletion (M8 P2c spec R7), as project.read decides on an
// undeleted one (access's sees, sawBeforeDeletion): by his workspace role
// now, which the Authorizer answers for project.list, which every active
// member of the workspace may — one who is none reads nothing, nor one of
// a role outside the three (Forbidden) — by his membership at the
// deletion, and by whether the project was public.
func (u *WebhookRender) beforeDeletion(ctx context.Context, reader uuid.UUID, row WebhookRow) (shared.RenderSeen, error) {
	grant, err := u.d.Auth.Authorize(ctx, shared.Actor{UserID: reader}, domain.ActionList, shared.Target{WorkspaceID: row.WorkspaceID})
	switch {
	case errors.Is(err, shared.ErrNotVisible) || errors.Is(err, shared.Forbidden()):
		return shared.RenderHidden, nil
	case err != nil:
		return shared.RenderHidden, err
	case sawBeforeDeletion(grant.WorkspaceRole, row):
		return shared.RenderGone, nil
	}
	return shared.RenderHidden, nil
}

// sawBeforeDeletion is access's sees (modules/access/domain/decide.go),
// copied, a module importing no other: the workspace's admin sees every
// project, an active member of it at its deletion sees it, and a workspace
// member or admin sees a public one. bootstrap's
// webhook_render_parity_test.go holds the two the same.
func sawBeforeDeletion(workspaceRole shared.Role, row WebhookRow) bool {
	return workspaceRole == shared.RoleAdmin || row.MemberAtDeletion ||
		(row.Public && slices.Contains([]shared.Role{shared.RoleMember, shared.RoleAdmin}, workspaceRole))
}
