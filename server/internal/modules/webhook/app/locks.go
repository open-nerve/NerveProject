package app

import (
	"context"
	"errors"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// named is what a call on the webhooks names (M8 P2b spec §2.8): the
// workspace slug names, a list's or a creation's; or, when id is not nil,
// the webhook id.
type named struct {
	slug string
	id   *uuid.UUID
}

// notFound is the 404 of what n names, whatever it is that the caller
// cannot have: webhook.not_found for a webhook, else workspace.not_found.
func (n named) notFound() error {
	if n.id != nil {
		return domain.ErrNotFound
	}
	return domain.ErrWorkspaceNotFound
}

// held is what a call holds once decided: the workspace; for a call on a
// webhook, the webhook, as a write's lock read it; and a write's URL as its
// body gives it, normalized and admitted, "" for none.
type held struct {
	workspaceID uuid.UUID
	webhook     domain.Webhook
	url         string
}

// write is a write of the webhooks as run takes it: what it names; whether
// it creates a webhook, in the workspace it names, and otherwise it names
// the webhook it writes; the URL its body gives, nil for none: a creation's always, a change's when it
// gives one, even the URL the webhook has (spec §2.8 step 3); and its
// refusal once decided, nil for none: a test delivery's while deliveries
// are off (M8 P2c spec §2.11).
type write struct {
	named
	createdID *uuid.UUID
	creates   bool
	url       *string
	refusal   error
}

// run is the one way a write of the webhooks takes its decision, its URL's
// check and its locks (M8 P2b spec §2.8, R3, R11), as navigation's Locks
// do. Outside the write's transaction and before any lock: what it names,
// read without a lock, and webhook.write decided on its workspace, which
// answers every 404 and 403 the locks would; then its refusal, if any;
// then its URL normalized, the host through HostNames; for a creation, its
// workspace's webhooks counted (belowLimit, M8 P2c spec R23); and the URL
// admitted by Addresses. So a refused caller has nothing checked, counted
// or resolved for him and takes no lock, a URL whose syntax is refused is
// not resolved, nor one of a workspace at its limit, and no lock is held
// while DNS answers. Then, in the write's transaction, the workspace's row
// and, for a webhook's write, the webhook's row FOR UPDATE after it; what
// it names read again under them; the decision again, which is final: a
// demotion, a leaving or a deletion committed before the locks refuses it
// here; and, for a creation, the count again, which is final too. A change
// of a role and a workspace's deletion lock the workspace's row FOR NO KEY
// UPDATE, and so does a creation, so that two creations in a workspace run
// one after the other; any other write of a webhook locks it FOR SHARE, so
// that each of those and it run one after the other, while such writes go
// on side by side. Then fn, with what the locks read and the URL.
func (d Deps) run(ctx context.Context, actor shared.Actor, w write, fn func(ctx context.Context, h held) error) error {
	pre, err := d.find(ctx, w.named)
	if err != nil {
		return err
	}
	if err := decide(ctx, d.Authorizer, actor, domain.ActionWrite, pre.workspaceID, w.notFound()); err != nil {
		return err
	}
	if w.refusal != nil {
		return w.refusal
	}
	var url string
	if w.url != nil {
		if url, err = domain.NormalizeURL(*w.url, d.HostNames.ASCII); err != nil {
			return err
		}
	}
	if w.creates {
		if err := d.belowLimit(ctx, pre.workspaceID); err != nil {
			return err
		}
	}
	if w.url != nil {
		if err := d.Addresses.Admit(ctx, url); err != nil {
			return err
		}
	}
	return d.Tx.WithinTx(ctx, func(ctx context.Context) error {
		h, err := d.lock(ctx, w, pre)
		if err != nil {
			return err
		}
		if err := decide(ctx, d.Authorizer, actor, domain.ActionWrite, h.workspaceID, w.notFound()); err != nil {
			return err
		}
		if w.creates {
			if err := d.belowLimit(ctx, h.workspaceID); err != nil {
				return err
			}
		}
		h.url = url
		return d.commitAdmin(ctx, actor, w, h, fn)
	})
}

// read is the one way a read of the webhooks takes its decision (M8 P2b
// spec §2.8): in one read-only snapshot transaction of its own, what it
// names, read without a lock, and webhook.read decided on its workspace;
// then fn. No lock: a read waits for no write.
func (d Deps) read(ctx context.Context, actor shared.Actor, n named, fn func(ctx context.Context, h held) error) error {
	return d.ReadTx.WithinTx(ctx, func(ctx context.Context) error {
		h, err := d.find(ctx, n)
		if err != nil {
			return err
		}
		if err := decide(ctx, d.Authorizer, actor, domain.ActionRead, h.workspaceID, n.notFound()); err != nil {
			return err
		}
		return fn(ctx, h)
	})
}

// find reads what n names without a lock: the webhook, and through it its
// workspace, or the workspace slug names. One that is not there is n's
// 404.
func (d Deps) find(ctx context.Context, n named) (held, error) {
	if n.id != nil {
		w, found, err := d.Store.FindWebhook(ctx, *n.id)
		switch {
		case err != nil:
			return held{}, err
		case !found:
			return held{}, n.notFound()
		}
		return held{workspaceID: w.WorkspaceID, webhook: w}, nil
	}
	id, found, err := d.Workspaces.WorkspaceBySlug(ctx, n.slug)
	switch {
	case err != nil:
		return held{}, err
	case !found:
		return held{}, n.notFound()
	}
	return held{workspaceID: id}, nil
}

// lock takes, in the transaction ctx carries, the locks of w on what it
// names, whose check found pre, and reads it again under them: for a
// creation, the workspace's row FOR NO KEY UPDATE as its slug names it now
// (M8 P2c spec R23); for a webhook, its workspace's row FOR SHARE, then its
// own row FOR UPDATE. A webhook never moves, so the check's read names its
// workspace. One deleted while its lock waited is w's 404.
func (d Deps) lock(ctx context.Context, w write, pre held) (held, error) {
	if w.creates {
		id, found, err := d.Workspaces.LockWorkspaceBySlug(ctx, w.slug)
		switch {
		case err != nil:
			return held{}, err
		case !found:
			return held{}, w.notFound()
		}
		return held{workspaceID: id}, nil
	}
	found, err := d.Workspaces.ShareWorkspaceByID(ctx, pre.workspaceID)
	switch {
	case err != nil:
		return held{}, err
	case !found:
		return held{}, w.notFound()
	}
	webhook, found, err := d.Store.LockWebhook(ctx, *w.id)
	switch {
	case err != nil:
		return held{}, err
	case !found:
		return held{}, w.notFound()
	}
	return held{workspaceID: webhook.WorkspaceID, webhook: webhook}, nil
}

// decide asks auth for action on the workspace for actor (M8 design 3.10):
// a workspace he does not see is notFound, the one value whatever he
// named; a role the rule refuses, any but an admin's, is the Authorizer's
// shared.Forbidden.
func decide(ctx context.Context, auth shared.Authorizer, actor shared.Actor, action shared.Action, workspaceID uuid.UUID, notFound error) error {
	_, err := auth.Authorize(ctx, actor, action, shared.Target{WorkspaceID: workspaceID})
	if errors.Is(err, shared.ErrNotVisible) {
		return notFound
	}
	return err
}
