package app

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"net/url"
	"slices"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/shared"
)

type Delegations struct {
	Enabled      bool
	Issuer       string
	Clients      ClientRegistry
	Store        DelegationStore
	Audit        DelegationAudit
	Reviews      ApprovalPort
	Handoffs     HandoffPort
	Destinations DestinationPort
	Targets      ConsentTargets
	Accounts     PasswordAccountReader
	Profiles     ProfileReader
	Hasher       PasswordHasher
	Lock         CredentialLock
	Tx           shared.TxManager
	Clock        Clock
}

// AuthorizationRequest contains only validated request values. No verifier
// or client secret is retained.
type AuthorizationRequest struct {
	ClientID, ClientDigest, Redirect, Scope, State, Challenge, Issuer string
	HasState                                                          bool
}

func (r AuthorizationRequest) Callback(code, failure string) string {
	u, err := url.Parse(r.Redirect)
	if err != nil {
		return ""
	}
	q := u.Query()
	if r.HasState {
		q.Set("state", r.State)
	}
	q.Set("iss", r.Issuer)
	if failure != "" {
		q.Set("error", failure)
	} else {
		q.Set("code", code)
	}
	u.RawQuery = q.Encode()
	return u.String()
}

func (s *Delegations) BeginInteraction(ctx context.Context, req AuthorizationRequest) (string, error) {
	if !s.Enabled || req.Issuer != s.Issuer || len(Browser(ctx)) == 0 {
		return "", shared.Forbidden()
	}
	data, err := json.Marshal(req)
	if err != nil {
		return "", err
	}
	h := nonce()
	err = s.Tx.WithinTx(ctx, func(ctx context.Context) error {
		now := s.Clock.Now()
		b, err := s.Store.RegisterBrowser(ctx, Browser(ctx), now)
		if err != nil {
			return err
		}
		// RegisterBrowser holds the browser row. After logout or expiry a
		// fresh request can only resume with the *next* login. Reserve its
		// generation on this request alone. Do not unbind the row (a delayed
		// bearer from another tab must not win the next binding) or move
		// earlier, even as-yet unpresented, requests to the new generation.
		if b.SessionID != nil && b.UserID != nil {
			cred, err := s.Lock.Check.Sessions.SessionCredential(ctx, *b.SessionID)
			if err != nil && !errors.Is(err, ErrNotFound) {
				return err
			}
			if sessionInvalid(cred, err, *b.UserID, s.Clock.Now()) != nil {
				b.Generation++
			}
		}
		return s.Store.CreateInteraction(ctx, DelegatedInteraction{HandleHash: digest(h), Browser: b.Locator, Generation: b.Generation, Request: data, ExpiresAt: now.Add(5 * time.Minute)})
	})
	return h, err
}

// Use only for read-only checks before a browser decision. Refusals hide
// the target, while a failed lookup can be retried without replaying a write.
func browserLookupError(err error) error {
	if IsInvalidGrant(err) {
		return shared.Forbidden()
	}
	return shared.ServerBusy(time.Second)
}

func (s *Delegations) inspect(ctx context.Context, h string) (AuthorizationRequest, RegisteredClient, error) {
	var req AuthorizationRequest
	var client RegisteredClient
	if !s.Enabled || !ValidLocator(h) || len(Browser(ctx)) != 32 {
		return req, client, shared.Forbidden()
	}
	v, err := s.Store.GetInteraction(ctx, digest(h), false)
	if err != nil {
		return req, client, browserLookupError(err)
	}
	if !bytes.Equal(v.Browser, Browser(ctx)) || v.DecidedAt != nil || !s.Clock.Now().Before(v.ExpiresAt) || json.Unmarshal(v.Request, &req) != nil || req.Issuer != s.Issuer {
		return req, client, shared.Forbidden()
	}
	// Metadata fetching belongs outside the transaction and before any callback.
	client, err = s.Clients.Revalidate(ctx, req.ClientID, req.Redirect, req.ClientDigest)
	if err != nil {
		return req, client, browserLookupError(err)
	}
	return req, client, nil
}

func sessionActor(ctx context.Context) (shared.Actor, error) {
	a, err := shared.RequireActor(ctx)
	if err != nil || a.SessionID == uuid.Nil() || a.APITokenID != uuid.Nil() || a.GrantID != uuid.Nil() || a.UserID == uuid.Nil() {
		return shared.Actor{}, shared.Forbidden()
	}
	return a, nil
}

func (s *Delegations) withSession(ctx context.Context, workspace uuid.UUID, bind bool, run func(context.Context, shared.Actor, DelegatedBrowser, LockedAccount) error) error {
	actor, err := sessionActor(ctx)
	if err != nil {
		return err
	}
	if len(Browser(ctx)) != 32 {
		return shared.Forbidden()
	}
	err = s.Tx.WithinTx(ctx, func(ctx context.Context) error {
		account, err := s.Lock.Lock(ctx, actor, s.Clock.Now())
		if err != nil {
			return err
		}
		// A logout does not lock the account. Hold this particular native
		// session until the decision commits, before any qualification or
		// browser locks. The later check still accounts for elapsed time.
		if err := s.Store.ShareDelegationSession(ctx, actor.SessionID, actor.UserID, s.Clock.Now()); err != nil {
			return err
		}
		if workspace != uuid.Nil() {
			if err := s.Targets.ProtectConsentTarget(ctx, workspace, actor.UserID); err != nil {
				return err
			}
		}
		var b DelegatedBrowser
		if bind {
			if _, err = s.Store.RegisterBrowser(ctx, Browser(ctx), s.Clock.Now()); err != nil {
				return err
			}
			b, err = s.Store.BindBrowser(ctx, Browser(ctx), actor.UserID, actor.SessionID, s.Clock.Now(), false)
		} else {
			b, err = s.Store.ShareBrowser(ctx, Browser(ctx))
		}
		if err != nil {
			return err
		}
		if b.SessionID == nil || *b.SessionID != actor.SessionID || b.UserID == nil || *b.UserID != actor.UserID {
			return shared.Forbidden()
		}
		if err := s.Lock.Check.CheckCaller(ctx, actor, s.Clock.Now()); err != nil {
			return err
		}
		return run(ctx, actor, b, account)
	})
	if errors.Is(err, ErrNotFound) {
		return shared.Forbidden()
	}
	return err
}

func (s *Delegations) interaction(ctx context.Context, h, csrf string, b DelegatedBrowser, bind bool) (DelegatedInteraction, error) {
	v, err := s.Store.GetInteraction(ctx, digest(h), true)
	if err != nil {
		return v, err
	}
	if v.DecidedAt != nil || !bytes.Equal(v.Browser, b.Locator) || v.Generation != b.Generation || !s.Clock.Now().Before(v.ExpiresAt) {
		return v, shared.Forbidden()
	}
	bound := v.UserID != nil && *v.UserID == *b.UserID && v.SessionID != nil && *v.SessionID == *b.SessionID
	if !bound && (!bind || v.UserID != nil) || !bind && !bytes.Equal(v.CsrfHash, digest(csrf)) {
		return v, shared.Forbidden()
	}
	return v, nil
}

func (s *Delegations) view(ctx context.Context, actor shared.Actor, r AuthorizationRequest, c RegisteredClient, i DelegatedInteraction) (ConsentView, error) {
	targets, rights, err := s.Targets.ListConsentTargets(ctx, actor.UserID, r.Scope)
	if err != nil {
		return ConsentView{}, err
	}
	existing, err := s.summaries(ctx, actor.UserID, c.ID)
	if err != nil {
		return ConsentView{}, err
	}
	origin, err := url.Parse(r.Redirect)
	if err != nil {
		return ConsentView{}, shared.Forbidden()
	}
	v := ConsentView{Application: c.Name, ClientID: c.ID, Verified: c.Verified, Multiple: c.Multiple,
		Origin: origin.Scheme + "://" + origin.Host, Resource: s.Issuer + "/api/mcp", Scope: r.Scope, Targets: targets, Rights: rights, ExpiresAt: i.ExpiresAt, Existing: existing}
	v.Snapshot = v.fingerprint()
	return v, nil
}

func (s *Delegations) Present(ctx context.Context, h string) (ConsentView, error) {
	r, c, err := s.inspect(ctx, h)
	if err != nil {
		return ConsentView{}, err
	}
	var v ConsentView
	err = s.withSession(ctx, uuid.Nil(), true, func(ctx context.Context, a shared.Actor, b DelegatedBrowser, _ LockedAccount) error {
		i, err := s.interaction(ctx, h, "", b, true)
		if err != nil {
			return err
		}
		v, err = s.view(ctx, a, r, c, i)
		if err != nil {
			return err
		}
		v.Csrf = nonce()
		i.UserID, i.SessionID, i.CsrfHash = b.UserID, b.SessionID, digest(v.Csrf)
		return s.Store.BindInteraction(ctx, i, s.Clock.Now())
	})
	return v, err
}

func choiceIntent(h string, c ConsentChoice) []byte {
	raw, _ := json.Marshal(c)
	return digest("consent/" + h + "/" + string(raw))
}
func proofRecord(token string, b DelegatedBrowser, intent []byte, at time.Time) DelegatedProof {
	return DelegatedProof{ProofHash: digest(token), Browser: b.Locator, Generation: b.Generation, UserID: *b.UserID, SessionID: *b.SessionID, Intent: intent, ExpiresAt: at}
}

func (s *Delegations) VerifyChoice(ctx context.Context, h, csrf, password string, c ConsentChoice) (string, error) {
	actor, err := sessionActor(ctx)
	if err != nil || !s.Enabled || len(password) > 1024 {
		return "", shared.Forbidden()
	}
	snapshot, err := s.Accounts.PasswordAccount(ctx, actor.UserID)
	if err != nil {
		return "", err
	}
	matched, _, err := s.Hasher.Verify(ctx, password, snapshot.PasswordHash)
	if err != nil || !matched {
		return "", shared.Forbidden()
	}
	token := nonce()
	err = s.withSession(ctx, uuid.Nil(), false, func(ctx context.Context, _ shared.Actor, b DelegatedBrowser, locked LockedAccount) error {
		if locked.PasswordHash != snapshot.PasswordHash {
			return shared.Forbidden()
		}
		if _, err := s.interaction(ctx, h, csrf, b, false); err != nil {
			return err
		}
		return s.Store.CreateProof(ctx, proofRecord(token, b, choiceIntent(h, c), s.Clock.Now().Add(5*time.Minute)))
	})
	return token, err
}

func (s *Delegations) Decide(ctx context.Context, h, csrf string, allow bool, choice *ConsentChoice, proof string) (string, error) {
	req, client, err := s.inspect(ctx, h)
	if err != nil {
		return "", err
	}
	var workspace uuid.UUID
	if allow {
		if choice == nil || choice.WorkspaceID == uuid.Nil() {
			return "", shared.Forbidden()
		}
		workspace = choice.WorkspaceID
	}
	var redirect string
	err = s.withSession(ctx, workspace, false, func(ctx context.Context, a shared.Actor, b DelegatedBrowser, _ LockedAccount) error {
		i, err := s.interaction(ctx, h, csrf, b, false)
		if err != nil {
			return err
		}
		if err := s.Store.ConsumeInteraction(ctx, i.HandleHash, i.CsrfHash, s.Clock.Now()); err != nil {
			return err
		}
		if !allow {
			redirect = req.Callback("", "access_denied")
			return s.Audit.RecordDelegation(ctx, a.UserID, uuid.Nil(), "deny", s.Clock.Now())
		}
		view, err := s.view(ctx, a, req, client, i)
		if err != nil {
			return err
		}
		decision, limits, err := view.selectLimits(*choice)
		if err != nil {
			return err
		}
		for _, r := range view.Rights {
			if r.Elevated && slices.Contains(choice.Rights, r.Key) {
				if err := s.Store.ConsumeProof(ctx, proofRecord(proof, b, choiceIntent(h, *choice), s.Clock.Now())); err != nil {
					return err
				}
				break
			}
		}
		decision.InteractionDigest = i.HandleHash
		code, err := s.issue(ctx, a, req, view, *choice, decision, limits)
		if err != nil {
			return err
		}
		redirect = req.Callback(code, "")
		return nil
	})
	if err != nil {
		return "", err
	}
	return redirect, nil
}
