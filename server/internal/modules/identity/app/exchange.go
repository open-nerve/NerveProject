package app

import (
	"context"
	"encoding/json"
	"errors"
	"slices"
	"strings"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/shared"
)

var ErrInvalidGrant = errors.New("invalid_grant")
var ErrInvalidScope = errors.New("invalid_scope")

// IsInvalidGrant distinguishes a definitive rejection from a failed lookup.
// A client can discard its refresh credentials on an invalid_grant response.
func IsInvalidGrant(err error) bool {
	if errors.Is(err, ErrInvalidGrant) || errors.Is(err, ErrInvalidClient) || errors.Is(err, ErrNotFound) {
		return true
	}
	var problem *shared.Error
	return errors.As(err, &problem) && (problem.Kind == shared.KindForbidden || problem.Kind == shared.KindNotFound || problem.Kind == shared.KindUnauthenticated)
}

func grantError(err error) error {
	if IsInvalidGrant(err) {
		return ErrInvalidGrant
	}
	return err
}

type ExchangeRequest struct {
	Client                       RegisteredClient
	Resource, Scope, Value, Kind string
	// The adapter checks the registered callback and code challenge with
	// the exact original request, never with regenerated query parameters.
	Match func(redirect, challenge string) bool
}
type TokenPair struct {
	Access, Refresh, Scope string
	ExpiresIn              int64
}

func narrow(original, want string) (string, bool) {
	if want == "" {
		return original, true
	}
	return RequestScope(want, strings.Split(original, " "))
}
func renew(base DelegatedCredential, g DelegatedGrant, kind string, now time.Time) (string, DelegatedCredential) {
	lifetime := 10 * time.Minute
	if kind == "refresh" {
		lifetime = 7 * 24 * time.Hour
	}
	end := now.Add(lifetime)
	if g.ExpiresAt.Before(end) {
		end = g.ExpiresAt
	}
	raw := nonce()
	return raw, DelegatedCredential{Digest: digest(raw), GrantID: g.ID, FamilyID: base.FamilyID, SessionID: base.SessionID, Scope: base.Scope, Kind: kind, ExpiresAt: end}
}

func (s *Delegations) checkGrant(g DelegatedGrant, c RegisteredClient, now time.Time) bool {
	return s.Enabled && g.Issuer == s.Issuer && g.Resource == s.Issuer+"/api/mcp" && g.ClientID == c.ID &&
		g.ClientDigest != "" && g.ClientDigest == c.Digest && g.RevokedAt == nil && now.Before(g.ExpiresAt)
}

func (s *Delegations) Exchange(ctx context.Context, r ExchangeRequest) (TokenPair, error) {
	if !s.Enabled || !ValidLocator(r.Value) || r.Kind != "code" && r.Kind != "refresh" || r.Resource != s.Issuer+"/api/mcp" {
		return TokenPair{}, ErrInvalidGrant
	}
	pre, err := s.Store.GetCredential(ctx, digest(r.Value))
	if err != nil {
		return TokenPair{}, grantError(err)
	}
	if pre.Kind != r.Kind {
		return TokenPair{}, ErrInvalidGrant
	}
	original, err := s.Store.GetGrant(ctx, pre.GrantID)
	if err != nil {
		return TokenPair{}, grantError(err)
	}
	if !s.checkGrant(original, r.Client, s.Clock.Now()) {
		return TokenPair{}, ErrInvalidGrant
	}
	var out TokenPair
	var replay bool
	err = s.Tx.WithinTx(ctx, func(ctx context.Context) error {
		if err := s.Targets.ProtectConsentTarget(ctx, original.WorkspaceID, original.UserID); err != nil {
			return err
		}
		g, err := s.Store.LockGrant(ctx, pre.GrantID)
		if err != nil {
			return err
		}
		// Read the credential again after waiting for another exchange.
		cred, err := s.Store.GetCredential(ctx, pre.Digest)
		if err != nil {
			return err
		}
		now := s.Clock.Now()
		if !s.checkGrant(g, r.Client, now) || g.Resource != r.Resource || cred.Kind != r.Kind || cred.GrantID != g.ID {
			return ErrInvalidGrant
		}
		if r.Kind == "code" && (r.Match == nil || !r.Match(g.RedirectUri, cred.Challenge)) {
			return ErrInvalidGrant
		}
		if cred.ConsumedAt != nil {
			replay = true
			return s.revoke(ctx, g, "replay", now)
		}
		if !now.Before(cred.ExpiresAt) {
			return ErrInvalidGrant
		}
		var ok bool
		cred.Scope, ok = narrow(cred.Scope, r.Scope)
		if !ok {
			return ErrInvalidScope
		}
		x, _, _, err := s.current(ctx, g, cred.Scope, true, nil)
		if err != nil {
			return err
		}
		// The grant lock serializes exchanges but does not stop the clock.
		// Use the actual consumption time for both expiry and token lifetimes.
		now = s.Clock.Now()
		if !now.Before(cred.ExpiresAt) || !now.Before(g.ExpiresAt) {
			return ErrInvalidGrant
		}
		if err := s.Store.ConsumeCredential(ctx, cred.Digest, now); err != nil {
			return err
		}
		token, access := renew(cred, g, "access", now)
		if err := s.Store.CreateCredential(ctx, access); err != nil {
			return err
		}
		out = TokenPair{Access: token, Scope: cred.Scope, ExpiresIn: int64(access.ExpiresAt.Sub(now) / time.Second)}
		if x.Persistent {
			refresh, row := renew(cred, g, "refresh", now)
			if err := s.Store.CreateCredential(ctx, row); err != nil {
				return err
			}
			out.Refresh = refresh
		} else if err := s.Store.ShortenGrant(ctx, g.ID, access.ExpiresAt); err != nil {
			return err
		}
		event := "exchange"
		if r.Kind == "refresh" {
			event = "refresh"
		}
		return s.Audit.RecordDelegation(ctx, g.UserID, g.ConnectionID, event, now)
	})
	if err != nil {
		return TokenPair{}, grantError(err)
	}
	if replay {
		return TokenPair{}, ErrInvalidGrant
	}
	return out, nil
}

func (s *Delegations) revoke(ctx context.Context, g DelegatedGrant, event string, now time.Time) error {
	if err := s.Store.RevokeGrant(ctx, g.ID, now); err != nil {
		return err
	}
	return s.Audit.RecordDelegation(ctx, g.UserID, g.ConnectionID, event, now)
}

func (s *Delegations) Revoke(ctx context.Context, client RegisteredClient, raw string) error {
	if !ValidLocator(raw) {
		return nil
	}
	c, err := s.Store.GetCredential(ctx, digest(raw))
	if errors.Is(err, ErrNotFound) {
		return nil
	}
	if err != nil {
		return err
	}
	if c.Kind == "code" {
		return nil
	}
	return s.Tx.WithinTx(ctx, func(ctx context.Context) error {
		g, err := s.Store.LockGrant(ctx, c.GrantID)
		if err != nil {
			return err
		}
		if g.ClientID != client.ID || g.RevokedAt != nil {
			return nil
		}
		return s.revoke(ctx, g, "revoke", s.Clock.Now())
	})
}

type DelegatedAccess struct {
	Active          ConsentWorkspace
	Persistent      bool
	Language        string
	Grant           DelegatedGrant
	Projects        []DelegatedProjectLimit
	WorkspaceRights []string
	Scope           string
	ExpiresAt       time.Time
}

func (a DelegatedAccess) Actor() shared.Actor {
	return shared.Actor{UserID: a.Grant.UserID, GrantID: a.Grant.ID}
}

func (s *Delegations) current(ctx context.Context, g DelegatedGrant, scope string, addFuture bool, active *ConsentWorkspace) (Selection, []DelegatedProjectLimit, []string, error) {
	var x Selection
	if err := json.Unmarshal(g.Selection, &x); err != nil {
		return x, nil, nil, err
	}
	targets, rights, err := s.Targets.ListConsentTargets(ctx, g.UserID, scope)
	if err != nil {
		return x, nil, nil, err
	}
	var w ConsentWorkspace
	for _, t := range targets {
		if t.ID == g.WorkspaceID {
			w = t
			break
		}
	}
	if w.CreationOnly != x.CreationOnly || w.Epoch != g.MembershipEpoch || w.ID == uuid.Nil() {
		return x, nil, nil, ErrInvalidGrant
	}
	rows, err := s.Store.ListProjectLimits(ctx, g.ID)
	if err != nil {
		return x, nil, nil, err
	}
	saved := map[uuid.UUID]DelegatedProjectLimit{}
	for _, row := range rows {
		saved[row.ProjectID] = row
	}
	if addFuture && x.FutureRead && x.AllProjects {
		var reads []string
		for _, r := range rights {
			if !r.Write && !r.Elevated && strings.HasPrefix(r.Key, "R.") {
				reads = append(reads, r.Key)
			}
		}
		for _, p := range w.Projects {
			if _, ok := saved[p.ID]; ok || !p.CreatedAt.After(g.CreatedAt) || p.Epoch != 1 {
				continue
			}
			eligible := intersect(consentKeys(p.Rights, intersect(reads, x.Rights)), x.FutureKeys)
			if len(eligible) == 0 {
				continue
			}
			row := DelegatedProjectLimit{GrantID: g.ID, ProjectID: p.ID, MembershipEpoch: p.Epoch, OwnOnly: p.OwnOnly, Rights: eligible}
			if err := s.Store.InsertProjectLimit(ctx, row); err != nil {
				return x, nil, nil, err
			}
			saved[p.ID] = row
		}
	}
	out := w.applyLimits(saved, x, g.CreatedAt)
	if err := s.creationRights(ctx, g.ID, &w); err != nil {
		return x, nil, nil, err
	}
	workspace := intersect(x.WorkspaceRights, w.Rights)
	if active != nil {
		*active = w
		active.Rights = workspace
	}
	if len(out) == 0 && len(workspace) == 0 {
		return x, nil, nil, ErrInvalidGrant
	}
	return x, out, workspace, nil
}

func effectiveLimits(w ConsentWorkspace, saved map[uuid.UUID]DelegatedProjectLimit) ([]DelegatedProjectLimit, []ConsentProject) {
	var out []DelegatedProjectLimit
	projects := []ConsentProject{}
	for _, p := range w.Projects {
		l, ok := saved[p.ID]
		if !ok || p.Epoch != l.MembershipEpoch {
			continue
		}
		l.Rights = intersect(l.Rights, p.Rights)
		if len(l.Rights) == 0 {
			continue
		}
		l.OwnOnly = l.OwnOnly || p.OwnOnly
		out = append(out, l)
		p.OwnOnly = l.OwnOnly
		p.Rights = l.Rights
		projects = append(projects, p)
	}
	return out, projects
}

func (s *Delegations) Access(ctx context.Context, raw string) (DelegatedAccess, error) {
	var result DelegatedAccess
	if !s.Enabled || !ValidLocator(raw) {
		return result, ErrInvalidGrant
	}
	at, err := s.Store.GetCredential(ctx, digest(raw))
	if err != nil {
		return result, grantError(err)
	}
	if at.Kind != "access" || at.ConsumedAt != nil || !s.Clock.Now().Before(at.ExpiresAt) {
		return result, ErrInvalidGrant
	}
	pre, err := s.Store.GetGrant(ctx, at.GrantID)
	if err != nil {
		return result, grantError(err)
	}
	// A registry outage must not mask a known revocation. The locked
	// grant and its exact client binding are still checked below.
	if pre.RevokedAt != nil || !s.Clock.Now().Before(pre.ExpiresAt) {
		return result, ErrInvalidGrant
	}
	client, err := s.Clients.Revalidate(ctx, pre.ClientID, pre.RedirectUri, pre.ClientDigest)
	if err != nil {
		return result, grantError(err)
	}
	err = s.Tx.WithinTx(ctx, func(ctx context.Context) error {
		if err := s.Targets.ProtectConsentTarget(ctx, pre.WorkspaceID, pre.UserID); err != nil {
			return err
		}
		g, err := s.Store.LockGrant(ctx, pre.ID)
		if err != nil {
			return err
		}
		now := s.Clock.Now()
		if !s.checkGrant(g, client, now) || !now.Before(at.ExpiresAt) {
			return ErrInvalidGrant
		}
		var active ConsentWorkspace
		selection, ps, ws, err := s.current(ctx, g, at.Scope, true, &active)
		if err != nil {
			return err
		}
		// Read the account preference once per authenticated request. Language
		// is presentation only, never an OAuth claim or part of a binding.
		profile, err := s.Profiles.GetProfile(ctx, g.UserID)
		if IsInvalidGrant(err) {
			// An absent profile says nothing about the validity of this grant.
			return shared.ServerBusy(time.Second)
		}
		if err != nil {
			return err
		}
		language := "en"
		if profile.Language == "zh-CN" {
			language = profile.Language
		}
		if err := s.Store.TouchGrant(ctx, g.ID, now); err != nil {
			return err
		}
		// Membership, profile and last-use reads can straddle token expiry.
		// Roll back the touch and newly discovered limits in that case.
		now = s.Clock.Now()
		if !now.Before(at.ExpiresAt) || !now.Before(g.ExpiresAt) {
			return ErrInvalidGrant
		}
		result = DelegatedAccess{Grant: g, Active: active, Persistent: selection.Persistent, Language: language, Projects: ps, WorkspaceRights: ws, Scope: at.Scope, ExpiresAt: at.ExpiresAt}
		return nil
	})
	if err != nil {
		return DelegatedAccess{}, grantError(err)
	}
	return result, nil
}

// Recheck uses fresh statements in the native transaction. The caller holds
// all business and qualification locks before acquiring the grant share.
func (s *Delegations) Recheck(ctx context.Context, initial DelegatedAccess) (DelegatedAccess, error) {
	g, err := s.Store.ShareGrant(ctx, initial.Grant.ID)
	if err != nil {
		return DelegatedAccess{}, err
	}
	return s.restrict(ctx, g, initial)
}

// RevalidateRead runs outside the business read snapshot, without locks
// or a write to last_used_at. A lost right cannot be regained in flight.
func (s *Delegations) RevalidateRead(ctx context.Context, initial DelegatedAccess) (DelegatedAccess, error) {
	g, err := s.Store.GetGrant(ctx, initial.Grant.ID)
	if err != nil {
		return DelegatedAccess{}, err
	}
	current, err := s.restrict(ctx, g, initial)
	if err != nil {
		return DelegatedAccess{}, err
	}
	// Unlike the write path, the initial statement held no grant lock.
	// A revocation or replacement may have committed during target lookup.
	g, err = s.Store.GetGrant(ctx, initial.Grant.ID)
	if err != nil {
		return DelegatedAccess{}, err
	}
	if !s.liveGrant(g, initial) {
		return DelegatedAccess{}, ErrInvalidGrant
	}
	return current, nil
}

func (s *Delegations) liveGrant(g DelegatedGrant, initial DelegatedAccess) bool {
	now := s.Clock.Now()
	return s.Enabled && g.Issuer == s.Issuer && g.Resource == s.Issuer+"/api/mcp" && g.ClientDigest == initial.Grant.ClientDigest &&
		g.ID == initial.Grant.ID && g.ClientID == initial.Grant.ClientID && g.ConnectionID == initial.Grant.ConnectionID &&
		g.WorkspaceID == initial.Grant.WorkspaceID && g.RevokedAt == nil && g.Version == initial.Grant.Version && g.UserID == initial.Grant.UserID &&
		now.Before(initial.ExpiresAt) && now.Before(g.ExpiresAt)
}

func (s *Delegations) restrict(ctx context.Context, g DelegatedGrant, initial DelegatedAccess) (DelegatedAccess, error) {
	if !s.liveGrant(g, initial) {
		return DelegatedAccess{}, ErrInvalidGrant
	}
	complete := initial.Active.Complete
	_, ps, ws, err := s.current(ctx, g, initial.Scope, false, &initial.Active)
	if err != nil {
		return DelegatedAccess{}, err
	}
	// An in-flight request cannot expand its targets.
	for i, p := range ps {
		j := slices.IndexFunc(initial.Projects, func(before DelegatedProjectLimit) bool { return p.ProjectID == before.ProjectID })
		if j < 0 {
			ps[i].Rights = nil
			continue
		}
		ps[i].OwnOnly = p.OwnOnly || initial.Projects[j].OwnOnly
		ps[i].Rights = intersect(p.Rights, initial.Projects[j].Rights)
	}
	ps = slices.DeleteFunc(ps, func(p DelegatedProjectLimit) bool { return len(p.Rights) == 0 })
	initial.Projects, initial.WorkspaceRights = ps, intersect(initial.WorkspaceRights, ws)
	initial.Active.Rights = initial.WorkspaceRights
	byID := make(map[uuid.UUID]DelegatedProjectLimit, len(ps))
	for _, p := range ps {
		byID[p.ProjectID] = p
	}
	active := initial.Active.Projects[:0]
	for _, p := range initial.Active.Projects {
		if target, ok := byID[p.ID]; ok {
			p.Rights, p.OwnOnly = target.Rights, target.OwnOnly
			active = append(active, p)
		}
	}
	initial.Active.Complete = complete && initial.Active.Complete && len(active) == len(initial.Active.Projects)
	initial.Active.Projects = active
	if len(ps) == 0 && len(initial.WorkspaceRights) == 0 || !s.liveGrant(g, initial) {
		return DelegatedAccess{}, ErrInvalidGrant
	}
	return initial, nil
}

func (s *Delegations) creationRights(ctx context.Context, g uuid.UUID, w *ConsentWorkspace) error {
	if !w.CreationOnly {
		return nil
	}
	used, err := s.Store.CreationUsed(ctx, g)
	if err != nil {
		return err
	}
	if used {
		w.Rights = consentKeys(w.Rights, []string{"C.key", "C.receipt"})
	}
	return nil
}
func SpendWorkspaceCreation(ctx context.Context, g, op uuid.UUID) error {
	c, ok := ctx.Value(commandKey{}).(commandCredential)
	if !ok || c.service == nil || !c.access.Active.CreationOnly || g != c.access.Grant.ID || op == uuid.Nil() || !slices.Contains(c.access.WorkspaceRights, "A.create_workspace") {
		return shared.Forbidden()
	}
	return c.service.Store.SpendCreation(ctx, g, op)
}
