package app

import (
	"context"
	"errors"
	"fmt"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/planning/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// WebhookRenderDeps are WebhookRender's ports: the rows it decides on, the
// full reads of a cycle and of a module, the project's facts, whose time
// zone a cycle's status is read in, the Authorizer and the business clock.
type WebhookRenderDeps struct {
	Rows    WebhookRows
	Objects interface {
		CycleReader
		ModuleReader
	}
	Facts FactsReader
	Auth  shared.Authorizer
	Clock Clock
}

// WebhookRender reads a cycle or a module for a webhook delivery as its
// reader, the webhook's owner, may read it at the attempt (M8 P2c spec 2.9,
// R6; M8 design 3.2, 3.6, 6.3). The reader has no credential there, and it
// needs none: beside the read use cases (Reads), not through them, it takes
// no lock and no transaction of its own. It reads in the transaction ctx
// carries, which the caller gives — the webhook worker's read-only snapshot
// (ReadTx) — so that the row, the decision and the full read see one
// snapshot. It decides as the read API does (see): cycle.read or
// module.read for shared.Actor{UserID: reader} on the project, with the
// creator; a grant of only his own work items refuses no such read.
type WebhookRender struct{ d WebhookRenderDeps }

// NewWebhookRender returns the render over d.
func NewWebhookRender(d WebhookRenderDeps) *WebhookRender { return &WebhookRender{d: d} }

// RenderedCycle is a cycle as WebhookRender answers it: Seen; the cycle as
// the read API shows it, for shared.RenderVisible; its project, for
// shared.RenderGone; nothing else, for shared.RenderHidden, nor with an error
// (shared.Rendering).
type RenderedCycle struct {
	Seen      shared.RenderSeen
	Cycle     domain.ReadCycle
	ProjectID uuid.UUID
}

// RenderedModule is a module as WebhookRender answers it, as RenderedCycle.
type RenderedModule struct {
	Seen      shared.RenderSeen
	Module    domain.Module
	ProjectID uuid.UUID
}

// Cycle renders the cycle id for reader (judge): visible, as getCycle
// answers it, its status on the clock's day in its project's time zone.
func (u *WebhookRender) Cycle(ctx context.Context, reader, id uuid.UUID) (RenderedCycle, error) {
	row, seen, err := u.judge(ctx, reader, domain.ActionCycleRead, u.d.Rows.WebhookCycleRow, id)
	if err != nil || seen != shared.RenderVisible {
		return RenderedCycle{Seen: seen, ProjectID: row.ProjectID}, err
	}
	c, found, err := u.d.Objects.GetCycle(ctx, id)
	switch {
	case err != nil:
		return RenderedCycle{Seen: seen}, err
	case !found:
		return RenderedCycle{Seen: seen}, fmt.Errorf("cycle %s read undeleted, then not there: not in one snapshot", id)
	}
	f, found, err := u.d.Facts.Facts(ctx, c.ProjectID)
	switch {
	case err != nil:
		return RenderedCycle{Seen: seen}, err
	case !found:
		return RenderedCycle{Seen: seen}, fmt.Errorf("project %s of cycle %s read visible, then not there: not in one snapshot", c.ProjectID, id)
	}
	out, err := readCycle(c, f.Timezone, u.d.Clock.Now())
	if err != nil {
		return RenderedCycle{Seen: seen}, err
	}
	return RenderedCycle{Seen: seen, Cycle: out}, nil
}

// Module renders the module id for reader (judge): visible, as getModule
// answers it, with its undeleted members.
func (u *WebhookRender) Module(ctx context.Context, reader, id uuid.UUID) (RenderedModule, error) {
	row, seen, err := u.judge(ctx, reader, domain.ActionModuleRead, u.d.Rows.WebhookModuleRow, id)
	if err != nil || seen != shared.RenderVisible {
		return RenderedModule{Seen: seen, ProjectID: row.ProjectID}, err
	}
	m, found, err := u.d.Objects.GetModule(ctx, id)
	switch {
	case err != nil:
		return RenderedModule{Seen: seen}, err
	case !found:
		return RenderedModule{Seen: seen}, fmt.Errorf("module %s read undeleted, then not there: not in one snapshot", id)
	}
	return RenderedModule{Seen: seen, Module: m}, nil
}

// judge reads the row of id through read and decides action on it for
// reader, as M8 design 3.6's table does: hidden when it is not there,
// purged too, and when the Authorizer refuses him action on its project —
// one he does not see, deleted too, or a role the rule does not allow
// (Forbidden: the workspace's admin who is not the project's member) —
// deleted or not; else gone when the row is deleted, and visible. It
// answers the row for gone and visible alone.
func (u *WebhookRender) judge(ctx context.Context, reader uuid.UUID, action shared.Action,
	read func(context.Context, uuid.UUID) (WebhookRow, bool, error), id uuid.UUID) (WebhookRow, shared.RenderSeen, error) {
	row, found, err := read(ctx, id)
	if err != nil || !found {
		return WebhookRow{}, shared.RenderHidden, err
	}
	target := shared.Target{WorkspaceID: row.WorkspaceID, ProjectID: row.ProjectID}
	if row.CreatedByID != nil {
		target.CreatorID = *row.CreatedByID
	}
	_, err = u.d.Auth.Authorize(ctx, shared.Actor{UserID: reader}, action, target)
	switch {
	case errors.Is(err, shared.ErrNotVisible) || errors.Is(err, shared.Forbidden()):
		return WebhookRow{}, shared.RenderHidden, nil
	case err != nil:
		return WebhookRow{}, shared.RenderHidden, err
	case row.Deleted:
		return row, shared.RenderGone, nil
	}
	return row, shared.RenderVisible, nil
}
