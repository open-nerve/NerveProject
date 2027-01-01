package app_test

import (
	"context"
	"errors"
	"testing"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

type versioned struct{ generation string }

func (v *versioned) WebhookGeneration(context.Context, uuid.UUID) (string, error) {
	return v.generation, nil
}

func TestWebhookDelegationFreezesVersionUnderNativeLocks(t *testing.T) {
	w := newWorld()
	g := &versioned{"v1"}
	d := w.deps()
	d.Generations = g
	input := app.AdminCommand{Action: "update", Workspace: acme, ID: hook, Active: new(false)}
	frozen, err := d.InspectAdmin(as(t), input)
	if err != nil || !frozen.Changed || !frozen.Takeover || frozen.Active || len(w.changes) != 0 {
		t.Fatal("missing read-only change preview")
	}
	protect, receipt := 0, 0
	ctx := app.WithAdminGuard(as(t), input, func(_ context.Context, current app.AdminEffect) error {
		protect++
		if current.Stamp != frozen.Stamp {
			return shared.ErrNotVisible
		}
		return nil
	}, func(_ context.Context, id uuid.UUID, changed bool) error {
		if id != hook || !changed || len(w.changes) != 1 {
			t.Fatal("receipt did not follow native write")
		}
		receipt++
		return nil
	})
	g.generation = "v2"
	u := app.NewUpdateWebhook(d)
	if _, err := u.Execute(ctx, hook, input.Patch()); !errors.Is(err, shared.ErrNotVisible) || protect != 1 || receipt != 0 || len(w.changes) != 0 {
		t.Fatal("same-time version change was accepted")
	}
	g.generation = "v1"
	if _, err := u.Execute(ctx, hook, input.Patch()); err != nil || protect != 2 || receipt != 1 {
		t.Fatal("did not save protected write")
	}
}

func TestWebhookDelegationUsesNativeSemanticsAndAddressRules(t *testing.T) {
	w := newWorld()
	d := w.deps()
	d.Generations = &versioned{"v1"}
	in := app.AdminCommand{Workspace: acme, ID: hook, Action: "update", Active: new(true)}
	got, err := d.InspectAdmin(as(t), in)
	if err != nil || got.Takeover || got.Changed {
		t.Fatal("an unchanged update took ownership")
	}
	w.rows[hook].webhook.Active = false
	w.rows[hook].webhook.DisabledReason = domain.DisabledFailures
	got, err = d.InspectAdmin(as(t), in)
	if err != nil || !got.Reenabled || !got.Changed || !got.Takeover {
		t.Fatal("re-enable impact missing")
	}
	w.admit = func(string) error { return shared.Forbidden() }
	if _, err = d.AdmitDestination(as(t), in, "https://example.com/private"); err == nil {
		t.Fatal("address check bypassed")
	}
	in.Workspace = uuid.NewV7()
	if _, err = d.InspectAdmin(as(t), in); err == nil {
		t.Fatal("wrong workspace")
	}
}
