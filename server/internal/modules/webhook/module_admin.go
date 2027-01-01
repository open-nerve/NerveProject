package webhook

import (
	"context"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/adapter/idna"
	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/app"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

type AdminCommand = app.AdminCommand
type AdminEffect = app.AdminEffect

// These read models deliberately have no URL, owner ID, response body,
// request headers, payload, signing state or key material.
type Subscription struct {
	ID            uuid.UUID
	Domain        string
	Events        []string
	Active, Owned bool
	Failures      int
	Disabled      string
	CreatedAt     time.Time
}
type Delivery struct {
	At                    time.Time
	Event, Error          string
	Attempt, GivenUpAfter int
	Status                *int
}

func (m *Module) PublicDomain(raw string) string { return idna.PublicDomain(raw) }

func subscription(row app.View, user uuid.UUID) Subscription {
	return Subscription{ID: row.ID, Domain: idna.PublicDomain(row.URL), Events: row.Events(), Active: row.Active,
		Owned: row.OwnerID == user, Failures: row.ConsecutiveFailures, Disabled: string(row.DisabledReason), CreatedAt: row.CreatedAt}
}

func (m *Module) Subscriptions(ctx context.Context, workspace uuid.UUID, slug string) ([]Subscription, error) {
	actor, err := shared.RequireActor(ctx)
	if err != nil {
		return nil, err
	}
	rows, err := m.uc.ListWebhooks.Execute(ctx, slug)
	if err != nil {
		return nil, err
	}
	out := make([]Subscription, 0, len(rows))
	for _, row := range rows {
		if row.WorkspaceID != workspace {
			return nil, shared.ErrNotVisible
		}
		out = append(out, subscription(row, actor.UserID))
	}
	return out, nil
}

func (m *Module) Subscription(ctx context.Context, workspace, id uuid.UUID) (Subscription, error) {
	actor, err := shared.RequireActor(ctx)
	if err != nil {
		return Subscription{}, err
	}
	v, err := m.uc.GetWebhook.Execute(ctx, id)
	if err != nil {
		return Subscription{}, err
	}
	if v.WorkspaceID != workspace {
		return Subscription{}, shared.ErrNotVisible
	}
	return subscription(v, actor.UserID), nil
}

func (m *Module) Deliveries(ctx context.Context, workspace, id uuid.UUID, limit int, after *string) ([]Delivery, string, error) {
	if _, err := m.Subscription(ctx, workspace, id); err != nil {
		return nil, "", err
	}
	page, err := m.uc.ListWebhookDeliveries.Execute(ctx, id, &limit, after)
	if err != nil {
		return nil, "", err
	}
	out := make([]Delivery, len(page.Logs))
	for i, row := range page.Logs {
		out[i] = Delivery{At: row.CreatedAt, Event: row.EventType, Error: string(row.ErrorKind), Attempt: row.Attempt, GivenUpAfter: row.GivenUpAfter, Status: row.ResponseStatus}
	}
	return out, page.NextCursor, nil
}

func (m *Module) InspectAdmin(ctx context.Context, in AdminCommand) (AdminEffect, error) {
	return m.admin.InspectAdmin(ctx, in)
}

func (m *Module) AdmitDestination(ctx context.Context, in AdminCommand, raw string) (AdminEffect, error) {
	return m.admin.AdmitDestination(ctx, in, raw)
}

// ApplyAdmin is the only delegated write entry. Return a newly generated
// secret only after the native transaction (including receipt) succeeded.
func (m *Module) ApplyAdmin(ctx context.Context, in AdminCommand, protect func(context.Context, AdminEffect) error, receipt func(context.Context, uuid.UUID, bool) error) (string, error) {
	ctx = app.WithAdminGuard(ctx, in, protect, receipt)
	var result app.WithSecret
	var err error
	switch in.Action {
	case "create":
		result, err = m.uc.CreateWebhook.Execute(ctx, in.Slug, in.Create())
	case "rotate":
		result, err = m.uc.RegenerateWebhookSecret.Execute(ctx, in.ID)
	case "update":
		_, err = m.uc.UpdateWebhook.Execute(ctx, in.ID, in.Patch())
	case "delete":
		err = m.uc.DeleteWebhook.Execute(ctx, in.ID)
	case "test":
		_, err = m.uc.PingWebhook.Execute(ctx, in.ID)
	default:
		return "", shared.ErrNotVisible
	}
	if err != nil {
		return "", err
	}
	return result.Secret, nil
}
