package app

import (
	"context"
	"net/url"
	"strings"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/mcp/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// Credentials is implemented by the trusted identity adapter, never by
// request arguments. The second read is in the caller's own transaction.
type Credentials interface {
	Authenticate(ctx context.Context, bearer, resource string) (domain.Delegation, error)
	Recheck(ctx context.Context, binding domain.Binding) (domain.Current, error)
}

// Authorization contains facts from one request only. It does not mint an
// actor. Read snapshots and final write checks must each load fresh facts.
type Authorization struct {
	domain.Delegation
	Current domain.Current
}

func (s Authorization) allowed(ctx context.Context, right string, now time.Time) (map[uuid.UUID]domain.Limit, error) {
	a, err := shared.RequireActor(ctx)
	if err != nil || a.UserID != s.User || !s.Matches(s.Current, now) {
		return nil, shared.Unauthenticated()
	}
	result := map[uuid.UUID]domain.Limit{}
	for _, v := range s.Eligible(s.Current, now, right) {
		result[v.Project] = v
	}
	return result, nil
}

func (s Authorization) Target(ctx context.Context, p uuid.UUID, right string, now time.Time) (WorkScope, error) {
	m, err := s.allowed(ctx, right, now)
	if err != nil {
		return WorkScope{}, err
	}
	v, ok := m[p]
	if !ok {
		return WorkScope{}, shared.ErrNotVisible
	}
	actor, err := shared.RequireActor(ctx)
	if err != nil {
		return WorkScope{}, err
	}
	return WorkScope{actor: actor, binding: s.Binding, target: v, right: right, WorkspaceID: s.Workspace, ProjectID: p, OwnOnly: v.OwnOnly}, nil
}

func (s Authorization) ProjectReads(ctx context.Context, native []shared.ProjectGrant, right string, now time.Time) ([]shared.ProjectGrant, error) {
	m, err := s.allowed(ctx, right, now)
	if err != nil {
		return nil, err
	}
	out := make([]shared.ProjectGrant, 0, len(native))
	for _, g := range native {
		if l, ok := m[g.ProjectID]; ok {
			g.OwnOnly = g.OwnOnly || l.OwnOnly
			out = append(out, g)
		}
	}
	return out, nil
}

// IssueKey extracts a candidate for ReadByKey. It never follows the link
// or performs a search. The issue owner verifies the canonical identifier.
func IssueKey(origin, slug, raw string) string {
	if !strings.ContainsAny(raw, "/:?#\\") {
		return raw
	}
	u, err := url.Parse(raw)
	if err != nil || u.User != nil || u.Host == "" || u.Scheme+"://"+u.Host != origin || u.RawQuery != "" || u.ForceQuery || u.Fragment != "" {
		return ""
	}
	prefix := "/" + slug + "/browse/"
	key, ok := strings.CutPrefix(u.Path, prefix)
	if !ok || slug == "" || strings.ContainsAny(key, "/:?#\\") {
		return ""
	}
	return key
}
