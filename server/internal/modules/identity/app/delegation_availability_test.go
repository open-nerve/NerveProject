package app

import (
	"context"
	"errors"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/shared"
	"github.com/open-nerve/NerveProject/server/internal/shared/sharedtest"
)

// Native command authorization runs before the operation guard. Only a
// definitive rejection may turn a recoverable operation into a terminal one.
func TestDelegatedCommandKeepsLookupFailureDistinct(t *testing.T) {
	t.Parallel()
	now := time.Now()
	grant := DelegatedGrant{
		ID: uuid.NewV7(), UserID: uuid.NewV7(), WorkspaceID: uuid.NewV7(), Issuer: "https://test.example", Resource: "https://test.example/api/mcp",
		ExpiresAt: now.Add(time.Hour), Selection: []byte(`{"WorkspaceRights":["C.context"]}`),
	}
	s := &lateGrantFailure{failingGrantStore: failingGrantStore{grant: grant}}
	d := &Delegations{Enabled: true, Issuer: grant.Issuer, Store: s, Targets: lookupTargets{store: &s.failingGrantStore}, Clock: sharedtest.Clock{At: now}}
	a := DelegatedAccess{Grant: grant, ExpiresAt: now.Add(time.Minute), WorkspaceRights: []string{"C.context"}}
	lock := CredentialLock{Locker: commandAccount{}}
	ctx := d.CommandContext(t.Context(), a)
	for _, failAt := range []int{1, 2} {
		for _, cause := range []error{nil, ErrNotFound, shared.Forbidden(), context.DeadlineExceeded, errors.New("temporary"), shared.RateLimited(time.Second), shared.Invalid()} {
			s.failAt, s.calls, s.err = failAt, 0, cause
			_, err := lock.Lock(ctx, a.Actor(), now)
			switch {
			case IsInvalidGrant(cause):
				if !errors.Is(err, shared.Unauthenticated()) {
					t.Errorf("grant read %d: expected invalid credentials, got %v", failAt, err)
				}
			case errors.Is(cause, shared.Invalid()):
				if !errors.Is(err, shared.ServerBusy(time.Second)) {
					t.Errorf("grant read %d: lookup failure was misclassified as a rejected business input: %v", failAt, err)
				}
			case !errors.Is(err, cause):
				t.Errorf("grant read %d: got %v, want %v", failAt, err, cause)
			}
		}
	}
}

type lateGrantFailure struct {
	failingGrantStore
	calls, failAt int
}

func (s *lateGrantFailure) GetGrant(context.Context, uuid.UUID) (DelegatedGrant, error) {
	s.calls++
	if s.failAt == s.calls {
		return s.grant, s.err
	}
	return s.grant, nil
}

type approvalBindingFailure struct {
	failingGrantStore
	browser         DelegatedBrowser
	credentialState SessionCredential
}

func (s *approvalBindingFailure) ShareDelegationSession(context.Context, uuid.UUID, uuid.UUID, time.Time) error {
	return s.fault("share-session")
}
func (s *approvalBindingFailure) ApprovalBrowser(context.Context, []byte) (DelegatedBrowser, error) {
	return s.browser, s.fault("browser")
}
func (s *approvalBindingFailure) ShareBrowser(context.Context, []byte) (DelegatedBrowser, error) {
	return s.browser, s.fault("share-browser")
}
func (s *approvalBindingFailure) SessionCredential(context.Context, uuid.UUID) (SessionCredential, error) {
	return s.credentialState, s.fault("session")
}

func TestApprovalBindingLookupAvailability(t *testing.T) {
	t.Parallel()
	ctx := t.Context()
	now := time.Now()
	user, session := uuid.NewV7(), uuid.NewV7()
	key := strings.Repeat("a", 64)
	store := &approvalBindingFailure{
		browser:         DelegatedBrowser{UserID: &user, SessionID: &session, Generation: 1},
		credentialState: SessionCredential{UserID: user, ExpiresAt: now.Add(time.Minute), UserActive: true},
	}
	s := &Delegations{Enabled: true, Store: store, Clock: sharedtest.Clock{At: now}}
	s.Lock.Check.Sessions = store
	for _, tc := range []struct {
		step  string
		check func() error
	}{
		{"share-session", func() error { return s.ShareApprovalSession(ctx, user, session) }},
		{"share-browser", func() error { return s.ShareApprovalBrowser(ctx, user, session, key, 1) }},
		{"browser", func() error { return s.CheckApprovalBinding(ctx, user, session, key, 1) }},
		{"session", func() error { return s.CheckApprovalBinding(ctx, user, session, key, 1) }},
		{"session", func() error { return s.ShareApprovalBrowser(ctx, user, session, key, 1) }},
	} {
		for _, cause := range []error{nil, ErrNotFound, shared.ErrNotVisible, context.DeadlineExceeded, errors.New("temporary"), shared.ServerBusy(time.Second)} {
			store.step, store.err = tc.step, cause
			if cause == nil {
				store.step = ""
			}
			err := tc.check()
			if IsInvalidGrant(cause) != IsInvalidGrant(err) || !IsInvalidGrant(cause) && !errors.Is(err, cause) {
				t.Errorf("%s: got %v for %v", tc.step, err, cause)
			}
		}
	}
}
