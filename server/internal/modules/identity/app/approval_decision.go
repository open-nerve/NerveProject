package app

import (
	"context"
	"crypto/hmac"
	"strconv"
	"strings"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// Password verification is expensive and runs outside database locks. The
// hash must still be current when the single-use proof is persisted.
func (s *Delegations) VerifyApproval(ctx context.Context, id uuid.UUID, token, password string) (string, error) {
	a, err := sessionActor(ctx)
	if err != nil || !s.Enabled || len(password) > 1024 {
		return "", shared.Forbidden()
	}
	snapshot, err := s.Accounts.PasswordAccount(ctx, a.UserID)
	if err != nil {
		return "", err
	}
	matched, _, err := s.Hasher.Verify(ctx, password, snapshot.PasswordHash)
	if err != nil || !matched {
		return "", shared.Forbidden()
	}
	var proof string
	verified := s.Clock.Now()
	err = s.withApproval(ctx, id, false, func(ctx context.Context, r reviewSession) error {
		if r.account.PasswordHash != snapshot.PasswordHash || !r.item.HighRisk || !hmac.Equal([]byte(token), []byte(r.token)) {
			return shared.Forbidden()
		}
		until := verified.Add(5 * time.Minute)
		if r.item.ExpiresAt.Before(until) {
			until = r.item.ExpiresAt
		}
		if !s.Clock.Now().Before(until) {
			return shared.Forbidden()
		}
		// The deadline is covered by the stored digest, so a late approval
		// cannot start another five-minute window.
		proof = strconv.FormatInt(until.UnixMicro(), 10) + "." + nonce()
		return s.Store.CreateProof(ctx, proofRecord(proof, r.browser, digest("approval/"+r.token), until))
	})
	if err != nil {
		return "", err
	}
	return proof, nil
}

func (s *Delegations) DecideApproval(ctx context.Context, id uuid.UUID, token string, allow bool, proof string) error {
	return s.withApproval(ctx, id, false, func(ctx context.Context, r reviewSession) error {
		if !hmac.Equal([]byte(token), []byte(r.token)) {
			return shared.Forbidden()
		}
		until := r.item.ExpiresAt
		if allow && r.item.HighRisk {
			raw, code, ok := strings.Cut(proof, ".")
			deadline, err := strconv.ParseInt(raw, 10, 64)
			if !ok || err != nil || !ValidLocator(code) {
				return shared.Forbidden()
			}
			until = time.UnixMicro(deadline)
			if until.After(r.item.ExpiresAt) || !s.Clock.Now().Before(until) {
				return shared.Forbidden()
			}
			p := proofRecord(proof, r.browser, digest("approval/"+r.token), s.Clock.Now())
			if err := s.Store.ConsumeProof(ctx, p); err != nil {
				return err
			}
		} else if proof != "" {
			return shared.Forbidden()
		}
		now := s.Clock.Now()
		if !now.Before(until) {
			return shared.Forbidden()
		}
		return s.Reviews.RecordDecision(ctx, r.item, r.subject, allow, now, until)
	})
}
