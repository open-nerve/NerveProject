package app

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"slices"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// AdminCommand is a fully resolved intent. A nil event list preserves the
// current subscription, an explicitly empty list unsubscribes all events.
type AdminCommand struct {
	Workspace, ID     uuid.UUID
	Slug, Action, URL string
	Events            []string
	Active            *bool
}

// URL belongs only to the sealed plan and signed-in account's review.
type AdminEffect struct {
	Target, Stamp, URL, PreviousURL      string
	Active, Changed, Takeover, Reenabled bool
	Events                               []string
}

func (a AdminCommand) Patch() domain.Patch {
	p := domain.Patch{Active: a.Active}
	if a.URL != "" {
		p.URL = &a.URL
	}
	if a.Events != nil {
		p.Project = new(slices.Contains(a.Events, "project"))
		p.Issue = new(slices.Contains(a.Events, "issue"))
		p.Cycle = new(slices.Contains(a.Events, "cycle"))
		p.Module = new(slices.Contains(a.Events, "module"))
		p.IssueComment = new(slices.Contains(a.Events, "issue_comment"))
	}
	return p
}

func (a AdminCommand) Create() NewWebhook {
	p := a.Patch()
	return NewWebhook{URL: a.URL, Active: a.Active == nil || *a.Active, Project: p.Project != nil && *p.Project,
		Issue: p.Issue != nil && *p.Issue, Cycle: p.Cycle != nil && *p.Cycle, Module: p.Module != nil && *p.Module, IssueComment: p.IssueComment != nil && *p.IssueComment}
}

func (v View) Events() []string {
	events := []string{}
	for _, f := range []struct {
		name    string
		enabled bool
	}{
		{"project", v.Project}, {"issue", v.Issue}, {"cycle", v.Cycle}, {"module", v.Module}, {"issue_comment", v.IssueComment},
	} {
		if f.enabled {
			events = append(events, f.name)
		}
	}
	return events
}

// InspectAdmin obtains the original write decision, without locks or any
// address resolution. Creation limits and permissions are repeated by run.
func (d Deps) InspectAdmin(ctx context.Context, in AdminCommand) (AdminEffect, error) {
	actor, err := shared.RequireActor(ctx)
	if err != nil {
		return AdminEffect{}, err
	}
	var effect AdminEffect
	err = d.ReadTx.WithinTx(ctx, func(ctx context.Context) error {
		n := named{slug: in.Slug}
		if in.ID != uuid.Nil() {
			n.id = &in.ID
		}
		h, err := d.find(ctx, n)
		if err != nil {
			return err
		}
		if err = decide(ctx, d.Authorizer, actor, domain.ActionWrite, h.workspaceID, n.notFound()); err != nil {
			return err
		}
		if in.Action == "create" {
			if err = d.belowLimit(ctx, h.workspaceID); err != nil {
				return err
			}
		}
		if in.Action == "test" && !d.DeliveryEnabled {
			return domain.ErrDeliveryDisabled
		}
		effect, err = d.adminEffect(ctx, actor, in, h)
		return err
	})
	return effect, err
}

// AdmitDestination is issued before preparation. No transaction spans DNS.
// Sending the address to CreateWebhook or UpdateWebhook repeats both checks.
func (d Deps) AdmitDestination(ctx context.Context, in AdminCommand, raw string) (AdminEffect, error) {
	if in.Action != "create" && in.Action != "update" {
		return AdminEffect{}, shared.ErrNotVisible
	}
	effect, err := d.InspectAdmin(ctx, in)
	if err != nil {
		return AdminEffect{}, err
	}
	effect.URL, err = domain.NormalizeURL(raw, d.HostNames.ASCII)
	if err != nil {
		return AdminEffect{}, err
	}
	if err = d.Addresses.Admit(ctx, effect.URL); err != nil {
		return AdminEffect{}, err
	}
	return effect, nil
}

func digestAdmin(values ...any) string {
	raw, _ := json.Marshal(values)
	h := sha256.Sum256(raw)
	return hex.EncodeToString(h[:])
}

func (d Deps) adminEffect(ctx context.Context, actor shared.Actor, in AdminCommand, h held) (AdminEffect, error) {
	if h.workspaceID != in.Workspace || h.webhook.ID != in.ID || (in.Action == "create") != (in.ID == uuid.Nil()) {
		return AdminEffect{}, shared.ErrNotVisible
	}
	var generation string
	if in.ID != uuid.Nil() {
		var err error
		generation, err = d.Generations.WebhookGeneration(ctx, in.ID)
		if err != nil {
			return AdminEffect{}, err
		}
	}
	before := h.webhook
	e := AdminEffect{Changed: true, PreviousURL: before.URL, Target: digestAdmin(actor.UserID, h.workspaceID, before, generation)}
	next := before
	switch in.Action {
	case "create":
		v := in.Create()
		next = domain.Webhook{URL: v.URL, Active: v.Active, Project: v.Project, Issue: v.Issue, Cycle: v.Cycle, Module: v.Module, IssueComment: v.IssueComment}
	case "update":
		next, e.Changed = before.Apply(in.Patch(), actor.UserID, time.Time{})
	case "rotate":
		next = before.Regenerated(d.Sealer.KeyID(), actor.UserID, time.Time{})
	case "test", "delete":
	default:
		return AdminEffect{}, shared.ErrNotVisible
	}
	e.Events = View{Webhook: next}.Events()
	e.Active, e.URL = next.Active, next.URL
	e.Takeover = before.OwnerID != actor.UserID && next.OwnerID == actor.UserID
	e.Reenabled = in.ID != uuid.Nil() && !before.Active && next.Active
	e.Stamp = digestAdmin(in, e)
	return e, nil
}

type adminKey struct{}
type adminGuard struct {
	input   AdminCommand
	protect func(context.Context, AdminEffect) error
	receipt func(context.Context, uuid.UUID, bool) error
}

// WithAdminGuard joins the original write inside its transaction; no outer
// transaction may hold a qualification lock during a URL admission check.
func WithAdminGuard(ctx context.Context, in AdminCommand, protect func(context.Context, AdminEffect) error, receipt func(context.Context, uuid.UUID, bool) error) context.Context {
	return context.WithValue(ctx, adminKey{}, adminGuard{in, protect, receipt})
}

func (d Deps) commitAdmin(ctx context.Context, actor shared.Actor, w write, h held, run func(context.Context, held) error) error {
	guard, ok := ctx.Value(adminKey{}).(adminGuard)
	if !ok {
		return run(ctx, h)
	}
	if guard.input.URL != h.url || guard.protect == nil || guard.receipt == nil {
		return shared.ErrNotVisible
	}
	e, err := d.adminEffect(ctx, actor, guard.input, h)
	if err != nil {
		return err
	}
	if err = guard.protect(ctx, e); err != nil {
		return err
	}
	if err = run(ctx, h); err != nil {
		return err
	}
	id := h.webhook.ID
	if w.createdID != nil {
		id = *w.createdID
	}
	if id == uuid.Nil() {
		return shared.ErrNotVisible
	}
	return guard.receipt(ctx, id, e.Changed)
}
