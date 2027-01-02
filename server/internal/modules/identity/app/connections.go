package app

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"strconv"
	"strings"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/shared"
)

func (s *Delegations) summary(ctx context.Context, g DelegatedGrant, language string, byScope map[string][]ConsentWorkspace) (ConnectionSummary, error) {
	var x Selection
	if err := json.Unmarshal(g.Selection, &x); err != nil {
		return ConnectionSummary{}, err
	}
	rows, err := s.Store.ListProjectLimits(ctx, g.ID)
	if err != nil {
		return ConnectionSummary{}, err
	}
	ids := make([]uuid.UUID, len(rows))
	for i, row := range rows {
		ids[i] = row.ProjectID
	}
	var effective *ConsentWorkspace
	if s.Enabled && g.Issuer == s.Issuer && g.Resource == s.Issuer+"/api/mcp" {
		targets, ok := byScope[x.Scope]
		if !ok {
			targets, _, err = s.Targets.ListConsentTargets(ctx, g.UserID, x.Scope)
			if err != nil {
				return ConnectionSummary{}, err
			}
			byScope[x.Scope] = targets
		}
		for _, target := range targets {
			if target.CreationOnly != x.CreationOnly || target.ID != g.WorkspaceID || target.Epoch != g.MembershipEpoch {
				continue
			}
			saved := make(map[uuid.UUID]DelegatedProjectLimit, len(rows))
			for _, row := range rows {
				saved[row.ProjectID] = row
			}
			target.applyLimits(saved, x, g.CreatedAt)
			if err := s.creationRights(ctx, g.ID, &target); err != nil {
				return ConnectionSummary{}, err
			}
			target.Rights = intersect(x.WorkspaceRights, target.Rights)
			if len(target.Rights)+len(target.Projects) > 0 {
				effective = &target
			}
			break
		}
	}
	var tools []ConnectionTool
	reason := "inactive"
	if !s.Enabled {
		reason = "service_disabled"
	} else if effective != nil {
		tools = s.Targets.EffectiveTools(*effective, language)
		reason = ""
		if len(tools) == 0 {
			reason = "insufficient_access"
		}
	}
	return ConnectionSummary{Effective: effective, Tools: tools, UnavailableReason: reason, ID: g.ConnectionID, Version: g.Version, Name: x.Name, Application: x.Application, ClientID: g.ClientID,
		WorkspaceID: g.WorkspaceID, Rights: x.Rights, Projects: ids, AllProjects: x.AllProjects, FutureRead: x.FutureRead, Persistent: x.Persistent,
		CreatedAt: g.CreatedAt, ExpiresAt: g.ExpiresAt, LastUsedAt: g.LastUsedAt}, nil
}

func (s *Delegations) summaries(ctx context.Context, user uuid.UUID, client string) ([]ConnectionSummary, error) {
	grants, err := s.Store.ListGrants(ctx, user, s.Clock.Now())
	if err != nil {
		return nil, err
	}
	out := []ConnectionSummary{}
	byScope := map[string][]ConsentWorkspace{}
	// Read once for this account, independently of the number of grants.
	language := "en"
	if len(grants) > 0 && s.Enabled {
		profile, err := s.Profiles.GetProfile(ctx, user)
		if err != nil {
			return nil, err
		}
		if profile.Language == "zh-CN" {
			language = profile.Language
		}
	}
	for _, g := range grants {
		if client != "" && g.ClientID != client {
			continue
		}
		item, err := s.summary(ctx, g, language, byScope)
		if err != nil {
			return nil, err
		}
		out = append(out, item)
	}
	return out, nil
}

func (s *Delegations) Connections(ctx context.Context) ([]ConnectionSummary, error) {
	a, err := sessionActor(ctx)
	if err != nil {
		return nil, err
	}
	return s.summaries(ctx, a.UserID, "")
}

// A read must not write a challenge to the database. Authenticate the
// challenge with the host-only cookie and bind it to this session, target
// and expiry. Revoking that exact version atomically makes it single-use.
func disconnectToken(key []byte, a shared.Actor, id uuid.UUID, version, deadline int64) string {
	mac := hmac.New(sha256.New, key)
	_, _ = fmt.Fprintf(mac, "disconnect/%s/%s/%s/%d/%d", a.UserID, a.SessionID, id, version, deadline)
	return strconv.FormatInt(deadline, 10) + "." + base64.RawURLEncoding.EncodeToString(mac.Sum(nil))
}

func (s *Delegations) Connection(ctx context.Context, id uuid.UUID) (ConnectionSummary, string, error) {
	a, err := sessionActor(ctx)
	if err != nil || len(Browser(ctx)) != 32 {
		return ConnectionSummary{}, "", shared.Forbidden()
	}
	rows, err := s.summaries(ctx, a.UserID, "")
	if err != nil {
		return ConnectionSummary{}, "", err
	}
	for _, item := range rows {
		if item.ID == id {
			return item, disconnectToken(Browser(ctx), a, id, item.Version, s.Clock.Now().Add(5*time.Minute).Unix()), nil
		}
	}
	return ConnectionSummary{}, "", shared.Forbidden()
}

func (s *Delegations) validConnectionToken(ctx context.Context, a shared.Actor, id uuid.UUID, version int64, token string) bool {
	prefix, _, _ := strings.Cut(token, ".")
	deadline, err := strconv.ParseInt(prefix, 10, 64)
	now := s.Clock.Now()
	return err == nil && len(Browser(ctx)) == 32 && deadline > now.Unix() && deadline <= now.Add(5*time.Minute).Unix() &&
		hmac.Equal([]byte(token), []byte(disconnectToken(Browser(ctx), a, id, version, deadline)))
}

func (s *Delegations) Disconnect(ctx context.Context, id uuid.UUID, version int64, csrf string) error {
	return s.withSession(ctx, uuid.Nil(), true, func(ctx context.Context, a shared.Actor, _ DelegatedBrowser, _ LockedAccount) error {
		if !s.validConnectionToken(ctx, a, id, version, csrf) {
			return shared.Forbidden()
		}
		grants, err := s.Store.ListGrants(ctx, a.UserID, s.Clock.Now())
		if err != nil {
			return err
		}
		for _, g := range grants {
			if g.ConnectionID != id || g.Version != version {
				continue
			}
			if err := s.Store.RevokeGrant(ctx, g.ID, s.Clock.Now()); err != nil {
				return err
			}
			if err := s.Store.SupersedeConsents(ctx, a.UserID, g.ClientID, s.Clock.Now()); err != nil {
				return err
			}
			return s.Audit.RecordDelegation(ctx, a.UserID, id, "disconnect", s.Clock.Now())
		}
		return shared.Forbidden()
	})
}

// Same-client decisions serialize under the account lock. The signed-in
// user must see the latest version and explicitly select the connection.
func (s *Delegations) version(ctx context.Context, user uuid.UUID, v ConsentView, c ConsentChoice) (uuid.UUID, int64, error) {
	var zero uuid.UUID
	if len(v.Existing) == 0 {
		if c.ReplaceID != nil || c.ReplaceVersion != nil || c.KeepExisting {
			return zero, 0, shared.Forbidden()
		}
		return uuid.NewV7(), 1, nil
	}
	for _, old := range v.Existing {
		if c.ReplaceID != nil && old.ID == *c.ReplaceID {
			continue
		}
		if strings.EqualFold(old.Name, strings.TrimSpace(c.Name)) {
			return zero, 0, shared.Forbidden()
		}
	}
	if c.KeepExisting && v.Multiple && c.ReplaceID == nil && c.ReplaceVersion == nil {
		return uuid.NewV7(), 1, nil
	}
	if c.KeepExisting || c.ReplaceID == nil || c.ReplaceVersion == nil {
		return zero, 0, shared.Forbidden()
	}
	grants, err := s.Store.ListGrants(ctx, user, s.Clock.Now())
	if err != nil {
		return zero, 0, err
	}
	for _, old := range grants {
		if old.ClientID == v.ClientID && old.ConnectionID == *c.ReplaceID && old.Version == *c.ReplaceVersion {
			if err := s.Store.RevokeGrant(ctx, old.ID, s.Clock.Now()); err != nil {
				return zero, 0, err
			}
			return old.ConnectionID, old.Version + 1, nil
		}
	}
	return zero, 0, shared.Forbidden()
}

func (s *Delegations) issue(ctx context.Context, a shared.Actor, r AuthorizationRequest, v ConsentView, c ConsentChoice, x Selection, ls []DelegatedProjectLimit) (string, error) {
	id, version, err := s.version(ctx, a.UserID, v, c)
	if err != nil {
		return "", err
	}
	raw, err := json.Marshal(x)
	if err != nil {
		return "", err
	}
	now := s.Clock.Now()
	if !now.Before(v.ExpiresAt) {
		return "", shared.Forbidden()
	}
	expires := now.Add(11 * time.Minute)
	if c.Persistent {
		expires = now.Add(30 * 24 * time.Hour)
	}
	g := DelegatedGrant{ID: uuid.NewV7(), ConnectionID: id, Version: version, UserID: a.UserID, ClientID: r.ClientID, ClientDigest: r.ClientDigest,
		Issuer: s.Issuer, Resource: v.Resource, RedirectUri: r.Redirect, WorkspaceID: c.WorkspaceID, MembershipEpoch: x.Epoch, Selection: raw, CreatedAt: now, ExpiresAt: expires}
	if err := s.Store.CreateGrant(ctx, g); err != nil {
		return "", err
	}
	for _, l := range ls {
		l.GrantID = g.ID
		if err := s.Store.InsertProjectLimit(ctx, l); err != nil {
			return "", err
		}
	}
	if err := s.Store.SupersedeConsents(ctx, a.UserID, r.ClientID, now); err != nil {
		return "", err
	}
	code := nonce()
	cred := DelegatedCredential{Digest: digest(code), GrantID: g.ID, Kind: "code", FamilyID: uuid.NewV7(), Scope: r.Scope,
		Challenge: r.Challenge, SessionID: a.SessionID, ExpiresAt: now.Add(time.Minute)}
	if err := s.Store.CreateCredential(ctx, cred); err != nil {
		return "", err
	}
	event := "consent"
	if version > 1 {
		event = "replace"
	}
	return code, s.Audit.RecordDelegation(ctx, a.UserID, id, event, now)
}
