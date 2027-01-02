package bootstrap

import (
	"context"
	"errors"
	"net/http"
	"slices"
	"strings"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/access"
	"github.com/open-nerve/NerveProject/server/internal/modules/identity"
	"github.com/open-nerve/NerveProject/server/internal/modules/mcp"
	"github.com/open-nerve/NerveProject/server/internal/modules/workspace"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// Reserved version-8 target. Native workspaces use v7. It never resolves
// a workspace row or contributes a normal membership.
func creationTarget() uuid.UUID { return uuid.MustParse("00000000-0000-8000-8000-000000000001") }

type consentTargets struct{ c composition }

func (t consentTargets) ProtectConsentTarget(ctx context.Context, workspaceID, userID uuid.UUID) error {
	if workspaceID == creationTarget() && userID != uuid.Nil() && t.c.cfg.Workspace.CreationEnabled {
		return nil
	}
	// Never materialize a guard for an arbitrary caller-supplied target.
	// This precheck is not the decision. The lock holder must re-read
	// current roles and epochs in a new statement before committing.
	_, active, err := t.c.workspace.OAuthMembership(ctx, workspaceID, userID)
	if err != nil {
		return err
	}
	if !active {
		return shared.Forbidden()
	}
	return t.c.workspace.ProtectMemberships(ctx, []workspace.PermissionLock{{WorkspaceID: workspaceID, UserID: userID}})
}

func (t consentTargets) ListConsentTargets(ctx context.Context, user uuid.UUID, scope string) ([]identity.ConsentWorkspace, []identity.ConsentRight, error) {
	rows, err := t.c.workspace.OAuthWorkspaces(ctx, user)
	if err != nil {
		return nil, nil, err
	}
	actions := consentActions(scope)
	out := make([]identity.ConsentWorkspace, 0, len(rows))
	for _, row := range rows {
		if row.WorkspaceID == creationTarget() {
			return nil, nil, shared.Forbidden()
		}
		w := identity.ConsentWorkspace{ID: row.WorkspaceID, Name: row.Name, Slug: row.Slug, Epoch: row.Epoch, Rights: []string{}, Projects: []identity.ConsentProject{}}
		if fixtureRight("C.context") {
			w.Rights = []string{"C.context"}
		} else {
			w.Rights = workspaceCapabilities(actions, row.Role)
		}
		active, err := t.c.project.OAuthProjects(ctx, w.ID, user)
		if err != nil {
			return nil, nil, err
		}
		for _, member := range active {
			p := identity.ConsentProject{ID: member.ProjectID, Name: member.Name, Identifier: member.Identifier, Timezone: member.Timezone, Epoch: member.Epoch,
				CreatedAt: member.CreatedAt, OwnOnly: member.Role == shared.RoleGuest && !member.GuestViewAll, Rights: []string{}}
			if !fixtureRight("C.context") {
				p.Rights = eligibleKeys(actions, access.Eligibility{Workspace: row.Role, Project: member.Role, GuestViewAll: member.GuestViewAll}, member.Archived)
				w.Projects = append(w.Projects, p)
				continue
			}
			for _, r := range actions {
				if r.Write && (member.Role == shared.RoleGuest || member.Archived) {
					continue
				}
				p.Rights = append(p.Rights, r.Key)
			}
			w.Projects = append(w.Projects, p)
		}
		if !fixtureRight("C.context") {
			visible, err := t.c.project.OAuthVisibleProjects(ctx, w.ID, user, row.Role)
			if err != nil {
				return nil, nil, err
			}
			for _, p := range visible {
				rights := eligibleKeys(actions, access.Eligibility{Workspace: row.Role, Public: true}, p.Archived)
				if len(rights) > 0 {
					w.Projects = append(w.Projects, identity.ConsentProject{ID: p.ProjectID, Identifier: p.Identifier, Name: p.Name, Timezone: p.Timezone,
						Epoch: p.MembershipEpoch, CreatedAt: p.CreatedAt, Rights: rights})
				}
			}
		}
		out = append(out, w)
	}
	if t.c.cfg.Workspace.CreationEnabled && !fixtureRight("C.context") && slices.ContainsFunc(actions, func(r identity.ConsentRight) bool { return r.Key == "A.create_workspace" }) {
		out = append(out, creationConsent())
	}
	return out, actions, nil
}

func consentActions(scope string) []identity.ConsentRight {
	var out []identity.ConsentRight
	scopes := strings.Fields(scope)
	all := slices.Contains(scopes, "nerve.delegate")
	live := (mcp.Contracts{}).Released()
	if fixtureRight("C.context") {
		live = (mcp.Contracts{}).Inventory()
	}
	for _, t := range live {
		for _, b := range t.Branches {
			if !b.Released && !fixtureRight(b.Right) {
				continue
			}

			write := b.Confirmation != 0
			if !all && write && (!slices.Contains(scopes, "nerve.collaborate") || b.Confirmation > 1 || b.Right != "C.resume" && !strings.Contains("WDPN", b.Right[:1])) {
				continue
			}
			if !all && !write && !strings.Contains("CR", b.Right[:1]) && (!slices.Contains(scopes, "nerve.collaborate") || !strings.HasPrefix(b.Right, "N.")) {
				continue
			}
			label, explanation := strings.Split(t.Hint, "。")[0], t.English
			if wording, ok := operationLabels[b.Right]; ok && !fixtureRight(b.Right) {
				label, explanation = wording[0], wording[1]
			}
			out = append(out, identity.ConsentRight{Key: b.Right, Daily: b.Daily, Tool: t.Name, Label: label, Description: explanation, Write: write, Elevated: b.Confirmation > 1})
		}
	}
	if !fixtureRight("C.context") && (all || slices.Contains(scopes, "nerve.collaborate")) {
		for _, r := range operationRights() {
			if !r.Elevated || all {
				out = append(out, r)
			}
		}
	}
	return out
}

func (c composition) resource(s *identity.Delegations) http.Handler {
	next := c.authorizedResource(s)
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_, raw, _ := strings.Cut(r.Header.Get("Authorization"), " ")
		acc, err := s.Access(r.Context(), raw)
		if err != nil || r.Context().Err() != nil {
			c.resourceFailure(w, r.Context(), err)
			return
		}
		next(w, r, acc)
	})
}

// Only an actual credential rejection warrants a challenge. A transient
// lookup error should not prompt a client to refresh or discard its grant.
func (c composition) resourceFailure(w http.ResponseWriter, ctx context.Context, err error) {
	switch {
	case errors.Is(ctx.Err(), context.Canceled):
		return
	case errors.Is(ctx.Err(), context.DeadlineExceeded), errors.Is(err, context.DeadlineExceeded):
		w.Header().Set("Cache-Control", "no-store")
		w.WriteHeader(http.StatusGatewayTimeout)
	case identity.IsInvalidGrant(err):
		identity.InvalidToken(w, c.cfg.MCP.PublicURL)
	default:
		w.Header().Set("Cache-Control", "no-store")
		w.WriteHeader(http.StatusServiceUnavailable)
	}
}

func creationConsent() identity.ConsentWorkspace {
	w := identity.ConsentWorkspace{ID: creationTarget(), Name: "创建一个新工作区", Epoch: 1, CreationOnly: true, Projects: []identity.ConsentProject{}}
	for k := range (mcp.Contracts{}).Released().Choices() {
		root, _, _ := strings.Cut(k, ":")
		root, _, _ = strings.Cut(root, "@")
		switch root {
		case "C.receipt", "C.key", "C.resume", "A.create_workspace":
			w.Rights = append(w.Rights, k)
		}
	}
	slices.Sort(w.Rights)
	return w
}
