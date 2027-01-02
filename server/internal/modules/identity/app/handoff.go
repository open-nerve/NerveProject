package app

import (
	"context"
	"crypto/hmac"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// HandoffInput deliberately accepts no operation, resource or actor IDs.
// Server-side intent determines the only permitted next action.
type HandoffInput struct {
	File     *HandoffFile
	Complete bool
}
type HandoffFile struct {
	Name        string
	Size        int64
	ContentType string
}
type HandoffHeader struct{ Name, Value string }
type HandoffUpload struct {
	URL       string
	Headers   []HandoffHeader
	ExpiresAt time.Time
}
type HandoffProgress struct {
	Kind            string
	Batches, Marked int
	Finished        bool
	Remaining       *int
}
type HandoffInvitation struct {
	ID           uuid.UUID
	Email, Token string
}
type HandoffResult struct {
	Secret        string
	Invitations   []HandoffInvitation
	Status        string
	Upload        *HandoffUpload
	URL           string
	ExpiresAt     time.Time
	Notifications []HandoffProgress
}

type HandoffPort interface {
	RunHandoff(context.Context, *Delegations, DelegatedAccess, ApprovalRecord, HandoffInput) (HandoffResult, error)
}

// HandoffApproval completes the locked browser interaction first. The
// business use case then obtains its own locks in native order and rechecks
// the original approval at the point of commitment. No transaction spans
// user input, file transfer, or multiple notification batches.
func (s *Delegations) HandoffApproval(ctx context.Context, id uuid.UUID, token string, input HandoffInput) (HandoffResult, error) {
	port := s.Handoffs
	if port == nil {
		return HandoffResult{}, shared.Forbidden()
	}
	var reviewed reviewSession
	err := s.reviewInteraction(ctx, id, false, true, func(_ context.Context, r reviewSession) error {
		if !hmac.Equal([]byte(r.token), []byte(token)) {
			return shared.Forbidden()
		}
		switch r.item.Handoff {
		case "upload":
			if (input.File != nil) == input.Complete {
				return shared.Forbidden()
			}
		case "notifications", "open", "invitations", "webhook":
			if input.File != nil || input.Complete {
				return shared.Forbidden()
			}
		default:
			return shared.Forbidden()
		}
		reviewed = r
		return nil
	})
	if err != nil {
		return HandoffResult{}, err
	}
	return port.RunHandoff(shared.WithActor(ctx, reviewed.access.Actor()), s, reviewed.access, reviewed.item, input)
}
