package app

import (
	"context"
	"errors"
	"strings"
	"time"
	"uuid"
)

type ClientBinding struct{ ID, Digest string }
type RetiredConnection struct{ UserID, ConnectionID uuid.UUID }

// ClientBindings is used only after migrations and before serving. An
// interaction can precede the first connection, or even the first login.
type ClientBindings interface {
	ActiveClientBindings(context.Context, string, time.Time) ([]ClientBinding, error)
	RetireClientBinding(context.Context, string, ClientBinding, time.Time) ([]RetiredConnection, error)
}

// keepsBinding consults durable local policy only. An unavailable database
// aborts the transaction. A remote outage must never be treated as removal.
func (c *RegisteredClients) keepsBinding(ctx context.Context, b ClientBinding) (bool, error) {
	if b.Digest == "" {
		return false, nil
	}
	if v, ok := c.config[b.ID]; ok {
		return registered(v, true).Digest == b.Digest, nil
	}
	if strings.HasPrefix(b.ID, "dcr-") {
		if len(c.policy.DCRRedirectURIs) == 0 {
			return false, nil
		}
		v, err := c.policy.Store.RegisteredOAuthClient(ctx, b.ID)
		if errors.Is(err, ErrNotFound) {
			return false, nil
		}
		if err != nil {
			return false, err
		}
		return v.ID == b.ID && c.allowedDynamic(v) && registered(v, false).Digest == b.Digest, nil
	}
	// On every actual use Revalidate still fetches fresh CIMD metadata.
	return c.policy.LoadDocument != nil && validURI(b.ID, false, true), nil
}

func (s *Delegations) ReconcileClients(ctx context.Context, clients *RegisteredClients, store ClientBindings) error {
	// Turning off the entire protocol suspends use. It doesn't withdraw the
	// registrations, and shouldn't require an available registration file.
	if !s.Enabled {
		return nil
	}
	return s.Tx.WithinTx(ctx, func(ctx context.Context) error {
		at := s.Clock.Now()
		pending, err := store.ActiveClientBindings(ctx, s.Issuer, at)
		if err != nil {
			return err
		}
		for _, b := range pending {
			keep, err := clients.keepsBinding(ctx, b)
			if err != nil {
				return err
			}
			if keep {
				continue
			}
			retired, err := store.RetireClientBinding(ctx, s.Issuer, b, at)
			if err != nil {
				return err
			}
			for _, row := range retired {
				if err := s.Audit.RecordDelegation(ctx, row.UserID, row.ConnectionID, "invalidated", at); err != nil {
					return err
				}
			}
		}
		return nil
	})
}
