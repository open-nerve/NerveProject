package app

import (
	"context"
	"encoding/json"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/shared"
)

type DestinationInput struct {
	Action, URL, Hook string
}

type DestinationView struct {
	Reference, Domain string
	ExpiresAt         time.Time
}

type DestinationPort interface {
	ValidateDestination(context.Context, DelegatedAccess, DestinationInput) (DestinationView, error)
}

// PrepareDestination issues an intent reference only. The connection review
// challenge cannot authorize a write, and neither client revalidation nor
// destination DNS may run inside a transaction. The later approval and native
// mutation both repeat authority and target checks.
func (s *Delegations) PrepareDestination(ctx context.Context, id uuid.UUID, version int64, token string, input DestinationInput) (DestinationView, error) {
	valid := input.Action == "create" && input.Hook == "" || input.Action == "update" && input.Hook != ""
	a, err := sessionActor(ctx)
	if err != nil || !s.Enabled || s.Destinations == nil || !s.validConnectionToken(ctx, a, id, version, token) ||
		input.URL == "" || !valid {
		return DestinationView{}, shared.Forbidden()
	}
	grants, err := s.Store.ListGrants(ctx, a.UserID, s.Clock.Now())
	if err != nil {
		return DestinationView{}, browserLookupError(err)
	}
	for _, grant := range grants {
		if grant.ConnectionID != id || grant.Version != version {
			continue
		}
		client, err := s.Clients.Revalidate(ctx, grant.ClientID, grant.RedirectUri, grant.ClientDigest)
		if err != nil {
			return DestinationView{}, browserLookupError(err)
		}
		var access DelegatedAccess
		err = s.withSession(ctx, grant.WorkspaceID, true, func(ctx context.Context, a shared.Actor, _ DelegatedBrowser, _ LockedAccount) error {
			g, err := s.Store.ShareGrant(ctx, grant.ID)
			if err != nil {
				return err
			}
			if g.ConnectionID != id || g.Version != version || g.UserID != a.UserID || g.WorkspaceID != grant.WorkspaceID ||
				!s.validConnectionToken(ctx, a, id, version, token) || !s.checkGrant(g, client, s.Clock.Now()) {
				return shared.Forbidden()
			}
			var x Selection
			if err := json.Unmarshal(g.Selection, &x); err != nil {
				return err
			}
			var w ConsentWorkspace
			_, projects, rights, err := s.current(ctx, g, x.Scope, false, &w)
			if err != nil {
				return browserLookupError(err)
			}
			if !w.Complete {
				return shared.Forbidden()
			}
			access = DelegatedAccess{Active: w, Grant: g, Projects: projects, WorkspaceRights: rights, Scope: x.Scope, ExpiresAt: g.ExpiresAt}
			return s.Lock.Check.CheckCaller(ctx, a, s.Clock.Now())
		})
		if err != nil {
			return DestinationView{}, err
		}
		return s.Destinations.ValidateDestination(shared.WithActor(ctx, access.Actor()), access, input)
	}
	return DestinationView{}, shared.Forbidden()
}
