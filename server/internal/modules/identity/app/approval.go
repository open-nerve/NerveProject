package app

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// ApprovalRecord exposes no executable parameters. Changes are only populated
// by a locked review after rechecking the grant's current field limits.
type ApprovalRecord struct {
	ID, User, WorkspaceID, Grant, ConnectionID       uuid.UUID
	Version                                          int64
	Issuer, Resource, Client, Digest                 string
	Application, Connection, Workspace, Tool, Status string
	HighRisk                                         bool
	CreatedAt, ExpiresAt                             time.Time
	Steps, Completed                                 int
	Bound                                            *ApprovalSubject
	Handoff                                          string
	Notifications                                    []HandoffProgress
	Changes                                          []string
}

type ApprovalSubject struct {
	UserID, SessionID uuid.UUID
	BrowserKey        string
	BrowserEpoch      int64
}

type ApprovalPort interface {
	Recent(context.Context, uuid.UUID, time.Time) ([]ApprovalRecord, error)
	Locate(context.Context, uuid.UUID, uuid.UUID) (ApprovalRecord, error)
	Review(context.Context, ApprovalRecord, ConsentWorkspace, ApprovalSubject, bool, time.Time) ([]string, error)
	RecordDecision(context.Context, ApprovalRecord, ApprovalSubject, bool, time.Time, time.Time) error
}

// The consumer calls these two methods on either side of the native
// qualification guard. Both run inside the business transaction, before
// taking the grant, lease or receipt locks. Ordinary delegations omit them.
func (s *Delegations) ShareApprovalSession(ctx context.Context, user, session uuid.UUID) error {
	if user == uuid.Nil() || session == uuid.Nil() || !s.Enabled {
		return shared.Forbidden()
	}
	err := s.Store.ShareDelegationSession(ctx, session, user, s.Clock.Now())
	if errors.Is(err, ErrNotFound) {
		return shared.Forbidden()
	}
	return err
}
func (s *Delegations) ShareApprovalBrowser(ctx context.Context, user, session uuid.UUID, browserKey string, generation int64) error {
	return s.approvalBinding(ctx, user, session, browserKey, generation, true)
}

// CheckApprovalBinding suppresses an unusable continuation on read paths.
// Execution must still use the locked pair above in the business transaction.
func (s *Delegations) CheckApprovalBinding(ctx context.Context, user, session uuid.UUID, browserKey string, generation int64) error {
	return s.approvalBinding(ctx, user, session, browserKey, generation, false)
}
func (s *Delegations) approvalBinding(ctx context.Context, user, session uuid.UUID, browserKey string, generation int64, lock bool) error {
	key, err := hex.DecodeString(browserKey)
	if err != nil || len(key) != 32 || generation < 1 || !s.Enabled {
		return shared.Forbidden()
	}
	read := s.Store.ApprovalBrowser
	if lock {
		read = s.Store.ShareBrowser
	}
	b, err := read(ctx, key)
	if err != nil && !errors.Is(err, ErrNotFound) {
		return err
	}
	if err != nil || b.Generation != generation || b.UserID == nil || *b.UserID != user || b.SessionID == nil || *b.SessionID != session {
		return shared.Forbidden()
	}
	return s.Lock.Check.CheckCaller(ctx, shared.Actor{UserID: user, SessionID: session}, s.Clock.Now())
}

// Recent progress remains minimal. Revoked connections and superseded
// grant versions are omitted, and none of the frozen step text is listed.
func (s *Delegations) Approvals(ctx context.Context) ([]ApprovalRecord, error) {
	actor, err := sessionActor(ctx)
	if err != nil || s.Reviews == nil {
		return nil, shared.Forbidden()
	}
	if !s.Enabled {
		return []ApprovalRecord{}, nil
	}
	rows, err := s.Reviews.Recent(ctx, actor.UserID, s.Clock.Now())
	if err != nil || len(rows) == 0 {
		return nil, err
	}
	grants, err := s.Store.ListGrants(ctx, actor.UserID, s.Clock.Now())
	if err != nil {
		return nil, err
	}
	byID := map[uuid.UUID]DelegatedGrant{}
	for _, g := range grants {
		byID[g.ID] = g
	}
	result := []ApprovalRecord{}
	// A login on another device must leave this browser's decisions untouched.
	// Check each distinct binding at most once, on this read only.
	valid := map[ApprovalSubject]bool{}
	for _, row := range rows {
		g, ok := byID[row.Grant]
		if !ok || !s.approvalGrant(row, g, actor.UserID) {
			// A revoked connection may leave committed notification batches.
			// Keep only the caller's own counts, with no connection or target.
			if row.User == actor.UserID && row.Tool == "update_notifications" && len(row.Notifications) > 0 {
				result = append(result, ApprovalRecord{ID: row.ID, Status: row.Status, Tool: row.Tool, CreatedAt: row.CreatedAt,
					ExpiresAt: row.ExpiresAt, Steps: row.Steps, Completed: row.Completed, Notifications: row.Notifications})
			}
			continue
		}
		var x Selection
		if err := json.Unmarshal(g.Selection, &x); err != nil {
			return nil, err
		}
		if p := row.Bound; p != nil && (row.Status == "prepared" || row.Status == "approval_required") {
			if _, known := valid[*p]; !known {
				err := s.CheckApprovalBinding(ctx, actor.UserID, p.SessionID, p.BrowserKey, p.BrowserEpoch)
				var denied *shared.Error
				if err != nil && (!errors.As(err, &denied) || (denied.Kind != shared.KindForbidden && denied.Kind != shared.KindUnauthenticated)) {
					return nil, err
				}
				valid[*p] = err == nil && p.UserID == actor.UserID
			}
			if !valid[*p] {
				row.Status = "expired"
			}
		}
		row.Connection, row.Application, row.Changes, row.Bound = x.Name, x.Application, nil, nil
		result = append(result, row)
	}
	return result, nil
}

func (s *Delegations) approvalGrant(r ApprovalRecord, g DelegatedGrant, user uuid.UUID) bool {
	return g.ID == r.Grant && r.User == user && g.UserID == user && g.WorkspaceID == r.WorkspaceID &&
		r.ConnectionID == g.ConnectionID && r.Version == g.Version && r.Client == g.ClientID && r.Resource == g.Resource &&
		r.Issuer == g.Issuer && g.Issuer == s.Issuer && g.Resource == s.Issuer+"/api/mcp" && g.RevokedAt == nil && s.Clock.Now().Before(g.ExpiresAt)
}

type reviewSession struct {
	item    ApprovalRecord
	subject ApprovalSubject
	browser DelegatedBrowser
	account LockedAccount
	token   string
	access  DelegatedAccess
}

// Check the registry outside the transaction. Locate is only a hint for
// lock ordering. The operation and the entire displayed diff are checked
// again under the grant and operation locks, before any decision is taken.
func (s *Delegations) withApproval(ctx context.Context, id uuid.UUID, present bool, run func(context.Context, reviewSession) error) error {
	return s.reviewInteraction(ctx, id, present, false, run)
}
func (s *Delegations) reviewInteraction(ctx context.Context, id uuid.UUID, present, handoff bool, run func(context.Context, reviewSession) error) error {
	a, err := sessionActor(ctx)
	if err != nil || s.Reviews == nil || !s.Enabled {
		return shared.Forbidden()
	}
	row, lookup := s.Reviews.Locate(ctx, a.UserID, id)
	if lookup != nil && !IsInvalidGrant(lookup) {
		return browserLookupError(lookup)
	}
	var client RegisteredClient
	if lookup == nil {
		g, err := s.Store.GetGrant(ctx, row.Grant)
		if err != nil {
			return browserLookupError(err)
		}
		if !s.approvalGrant(row, g, a.UserID) {
			return shared.Forbidden()
		}
		client, err = s.Clients.Revalidate(ctx, g.ClientID, g.RedirectUri, g.ClientDigest)
		if err != nil {
			return browserLookupError(err)
		}
	}
	return s.withSession(ctx, row.WorkspaceID, present, func(ctx context.Context, a shared.Actor, b DelegatedBrowser, account LockedAccount) error {
		prepared := row.Handoff != "" && row.Status == "prepared"
		if lookup != nil || id != row.ID || handoff && !prepared || !handoff && row.Status != "approval_required" && (!present || !prepared) {
			return shared.Forbidden()
		}
		g, err := s.Store.ShareGrant(ctx, row.Grant)
		if err != nil {
			return err
		}
		if !s.approvalGrant(row, g, a.UserID) || !s.checkGrant(g, client, s.Clock.Now()) {
			return shared.Forbidden()
		}
		var x Selection
		if err := json.Unmarshal(g.Selection, &x); err != nil {
			return err
		}
		var current ConsentWorkspace
		_, projects, workspace, err := s.current(ctx, g, x.Scope, false, &current)
		if err != nil {
			return browserLookupError(err)
		}
		subject := ApprovalSubject{a.UserID, a.SessionID, hex.EncodeToString(b.Locator), b.Generation}
		row.Changes, err = s.Reviews.Review(ctx, row, current, subject, present, s.Clock.Now())
		if err != nil {
			return err
		}
		if !s.Clock.Now().Before(row.ExpiresAt) || !s.Clock.Now().Before(g.ExpiresAt) || len(row.Changes) != row.Steps || row.Steps == 0 {
			return shared.Forbidden()
		}
		if err := s.Lock.Check.CheckCaller(ctx, a, s.Clock.Now()); err != nil {
			return err
		}
		row.Workspace, row.Connection, row.Application = current.Name, x.Name, x.Application
		access := DelegatedAccess{Active: current, Grant: g, Projects: projects, WorkspaceRights: workspace, Scope: x.Scope, ExpiresAt: g.ExpiresAt}
		return run(ctx, reviewSession{item: row, subject: subject, browser: b, account: account, token: approvalToken(b, row), access: access})
	})
}

// The operation's single conditional transition consumes this challenge.
// The browser key is held in a host-only, HttpOnly cookie. The operation ID
// on its own grants no right to sign or execute anything.
func approvalToken(b DelegatedBrowser, r ApprovalRecord) string {
	mac := hmac.New(sha256.New, b.Locator)
	_, _ = fmt.Fprintf(mac, "approval/%s/%s/%d/%s/%s/%d/%s/%d", *b.UserID, *b.SessionID, b.Generation, r.ID, r.Grant, r.Version, r.Digest, r.ExpiresAt.UnixMicro())
	return base64.RawURLEncoding.EncodeToString(mac.Sum(nil))
}

func (s *Delegations) PresentApproval(ctx context.Context, id uuid.UUID) (ApprovalRecord, string, error) {
	var item ApprovalRecord
	var token string
	err := s.withApproval(ctx, id, true, func(_ context.Context, r reviewSession) error {
		item, token = r.item, r.token
		return nil
	})
	if err != nil {
		return ApprovalRecord{}, "", err
	}
	return item, token, nil
}
