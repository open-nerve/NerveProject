package bootstrap

import (
	"context"
	"net/http"
	"slices"
	"strings"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/identity"
	"github.com/open-nerve/NerveProject/server/internal/modules/mcp"
	"github.com/open-nerve/NerveProject/server/internal/modules/workspace"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

type consentTargets struct{ c composition }

func (t consentTargets) ProtectConsentTarget(ctx context.Context, workspaceID, userID uuid.UUID) error {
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
		w := identity.ConsentWorkspace{ID: row.WorkspaceID, Name: row.Name, Slug: row.Slug, Epoch: row.Epoch, Rights: []string{}, Projects: []identity.ConsentProject{}}
		for _, r := range actions {
			if strings.HasPrefix(r.Key, "C.") {
				w.Rights = append(w.Rights, r.Key)
			}
		}
		active, err := t.c.project.OAuthProjects(ctx, w.ID, user)
		if err != nil {
			return nil, nil, err
		}
		for _, member := range active {
			p := identity.ConsentProject{ID: member.ProjectID, Name: member.Name, Identifier: member.Identifier, Epoch: member.Epoch,
				CreatedAt: member.CreatedAt, OwnOnly: member.Role == shared.RoleGuest && !member.GuestViewAll, Rights: []string{}}
			for _, r := range actions {
				if r.Write && (member.Role == shared.RoleGuest || member.Archived) {
					continue
				}
				p.Rights = append(p.Rights, r.Key)
			}
			w.Projects = append(w.Projects, p)
		}
		out = append(out, w)
	}
	return out, actions, nil
}

func consentActions(scope string) []identity.ConsentRight {
	var out []identity.ConsentRight
	scopes := strings.Fields(scope)
	all := slices.Contains(scopes, "nerve.delegate")
	for _, t := range (mcp.Contracts{}).Inventory() {
		for _, b := range t.Branches {
			if !b.Released && !fixtureRight(b.Right) {
				continue
			}
			write := b.Confirmation != 0
			if !all && write && (!slices.Contains(scopes, "nerve.collaborate") || b.Confirmation > 1 || !strings.Contains("WDPN", b.Right[:1])) {
				continue
			}
			if !all && !write && !strings.Contains("CR", b.Right[:1]) {
				continue
			}
			out = append(out, identity.ConsentRight{Key: b.Right, Tool: t.Name, Label: t.Hint, Description: t.English, Write: write, Elevated: b.Confirmation > 1})
		}
	}
	return out
}

func (c composition) resource(s *identity.Delegations) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_, raw, _ := strings.Cut(r.Header.Get("Authorization"), " ")
		acc, err := s.Access(r.Context(), raw)
		if err == nil {
			acc, err = s.RevalidateRead(r.Context(), acc)
		}
		if err != nil {
			identity.Challenge(w, c.cfg.MCP.PublicURL)
			return
		}
		serveAuthorized(w, r, acc)
	})
}
