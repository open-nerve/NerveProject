package app

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"slices"
	"strings"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/project/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// AdminView contains no private project data except names intended for the
// current administrator's confirmation. Revision binds the entire dictionary
// and project settings without putting their contents in a receipt.
type AdminView struct {
	Name, Identifier, Timezone, ResourceName, Stamp, Revision string
	Members, RowOwners, Labels                                []uuid.UUID
	Changed                                                   bool
	JoinRole                                                  shared.Role
	callerEpoch                                               int64
}
type AdminMember struct {
	MemberID        uuid.UUID
	Role            int16
	IsActive        bool
	MembershipEpoch int64
}

type AdminProjects interface {
	AdminProjectMembers(context.Context, uuid.UUID) ([]AdminMember, error)
	ProjectReader
	MembershipReader
	IdentifierReader
	ProjectNameTaken(context.Context, uuid.UUID, string) (bool, error)
	HasOtherAdmin(context.Context, uuid.UUID, uuid.UUID) (bool, error)
}
type AdminPreview struct {
	Workspaces WorkspaceDirectory
	Auth       shared.Authorizer
	Projects   AdminProjects
	States     StateLister
	Labels     LabelLister
	Issues     IssueCascade
}

func adminDigest(v ...any) string {
	raw, err := json.Marshal(v)
	if err != nil {
		return ""
	}
	h := sha256.Sum256(raw)
	return hex.EncodeToString(h[:])
}

// Creation and its initialization steps run in separate transactions. A
// returned project ID and time alone cannot prove the rest of the dictionary.
func (u AdminPreview) snapshot(ctx context.Context, id, by uuid.UUID) (AdminView, domain.Project, []domain.State, []domain.Label, error) {
	var v AdminView
	p, found, err := u.Projects.GetProject(ctx, id, by)
	if err != nil {
		return v, p, nil, nil, err
	}
	if !found {
		return v, p, nil, nil, domain.ErrNotFound
	}
	states, err := u.States.ListStates(ctx, id)
	if err != nil {
		return v, p, nil, nil, err
	}
	labels, err := u.Labels.ListLabels(ctx, id)
	if err != nil {
		return v, p, nil, nil, err
	}
	roles, err := u.Projects.AdminProjectMembers(ctx, id)
	if err != nil {
		return v, p, nil, nil, err
	}
	// Preferences are unrelated to an administration request.
	p.SortOrder = nil
	v.Name, v.Identifier, v.Timezone, v.Members = p.Name, p.Identifier, p.Timezone, p.MemberIDs
	for _, m := range roles {
		v.RowOwners = append(v.RowOwners, m.MemberID)
		if m.MemberID == by && m.IsActive {
			v.callerEpoch = m.MembershipEpoch
		}
	}
	v.Revision = adminDigest(p, roles, states, labels)
	v.Changed = true
	return v, p, states, labels, nil
}

func (u AdminPreview) Revision(ctx context.Context, id uuid.UUID) (AdminView, error) {
	actor, err := shared.RequireActor(ctx)
	if err != nil {
		return AdminView{}, err
	}
	v, p, _, _, err := u.snapshot(ctx, id, actor.UserID)
	if err != nil {
		return AdminView{}, err
	}
	if p.ArchivedAt != nil || p.MemberRole == nil || *p.MemberRole != shared.RoleAdmin || v.callerEpoch == 0 {
		return AdminView{}, shared.ErrNotVisible
	}
	// The first receipt outlives the encrypted plan. A separate digest
	// proves the original locator without persisting the human-readable
	// key and without disclosing later changes via an older connection.
	v.Revision += "." + adminDigest(id, p.Identifier, v.callerEpoch)
	return v, nil
}

func (m ActiveMembership) MatchesCreatedProject(revision string) bool {
	_, locator, ok := strings.Cut(revision, ".")
	return ok && m.Role == shared.RoleAdmin && !m.Archived && m.Epoch > 0 &&
		locator == adminDigest(m.ProjectID, m.Identifier, m.Epoch)
}
func (u AdminPreview) Inspect(ctx context.Context, s AdminCommand) (AdminView, error) {
	var v AdminView
	actor, err := shared.RequireActor(ctx)
	if err != nil {
		return v, err
	}
	if s.Right == "J.create" {
		return u.start(ctx, actor, s)
	}
	action := s.action()
	if action == "" || s.Project == uuid.Nil() {
		return v, shared.ErrNotVisible
	}
	g, err := decide(ctx, u.Auth, actor, action, s.Workspace, s.Project, domain.ErrNotFound)
	if err != nil {
		return v, err
	}
	if s.Right == "J.join" || s.Right == "J.leave" {
		return u.self(ctx, s, actor, g)
	}
	v, p, states, labels, err := u.snapshot(ctx, s.Project, actor.UserID)
	if err != nil {
		return v, err
	}
	if p.WorkspaceID != s.Workspace {
		return AdminView{}, shared.ErrNotVisible
	}
	if s.Right != "J.delete" && (p.ArchivedAt != nil) != (s.Right == "J.unarchive") {
		return AdminView{}, domain.ErrArchived
	}
	v.Stamp = adminDigest(s, v.Revision)
	switch s.Right {
	case "J.update":
		err = u.settings(ctx, s, p)
	case "J.archive", "J.unarchive", "J.delete":
	default:
		if s.Kind == "state" {
			err = u.state(ctx, s, &v, states)
		} else {
			err = adminLabel(s, &v, labels)
		}
	}
	return v, err
}

func (u AdminPreview) start(ctx context.Context, actor shared.Actor, s AdminCommand) (AdminView, error) {
	var v AdminView
	c, err := domain.CheckNewProject(s.Creation())
	if err != nil {
		return v, err
	}
	ws, _, err := findWorkspaceAndDecide(ctx, u.Workspaces, u.Auth, actor, s.Slug, domain.ActionCreate)
	if err != nil {
		return v, err
	}
	if s.Project != uuid.Nil() || ws.ID != s.Workspace {
		return v, shared.ErrNotVisible
	}
	_, err = decide(ctx, u.Auth, actor, domain.ActionCheckIdentifier, ws.ID, uuid.Nil(), domain.ErrWorkspaceNotFound)
	if err != nil {
		return v, err
	}
	if err := u.identity(ctx, domain.Project{WorkspaceID: ws.ID}, c.Name, c.Identifier); err != nil {
		return v, err
	}
	v.Identifier, v.Name, v.Timezone, v.Changed = c.Identifier, c.Name, ws.Timezone, true
	v.Stamp = adminDigest(s, ws)
	return v, nil
}
func (u AdminPreview) identity(ctx context.Context, p domain.Project, name, key string) error {
	if key != "" && key != p.Identifier {
		exists, err := u.Projects.IdentifierTaken(ctx, p.WorkspaceID, key)
		if err != nil {
			return err
		}
		if exists {
			return domain.ErrIdentifierTaken
		}
	}
	if name != "" && name != p.Name {
		exists, err := u.Projects.ProjectNameTaken(ctx, p.WorkspaceID, name)
		if err != nil {
			return err
		}
		if exists {
			return domain.ErrNameTaken
		}
	}
	return nil
}
func (u AdminPreview) settings(ctx context.Context, s AdminCommand, p domain.Project) error {
	if _, err := domain.CheckProjectPatch(s.Patch()); err != nil {
		return err
	}
	if err := u.identity(ctx, p, s.Name, domain.Identifier(s.Identifier)); err != nil {
		return err
	}
	ids := slices.DeleteFunc([]uuid.UUID{s.Lead, s.Assignee}, func(v uuid.UUID) bool { return v == uuid.Nil() })
	if len(ids) == 0 {
		return nil
	}
	m, err := u.Projects.Memberships(ctx, p.ID, ids)
	if err != nil {
		return err
	}
	for _, id := range ids {
		if !m[id].Active || !domain.CanAssign(m[id].Role) {
			return shared.ErrNotVisible
		}
	}
	return nil
}

func (u AdminPreview) state(ctx context.Context, s AdminCommand, v *AdminView, states []domain.State) error {
	var target *domain.State
	for i, st := range states {
		if st.ID == s.Resource {
			target = &states[i]
		} else if s.Name != "" && st.Name == s.Name {
			return domain.ErrStateNameTaken
		}
	}
	if s.Right == "J.create_workflow" {
		return domain.CheckNewState(s.NewState())
	}
	if target == nil {
		return domain.ErrStateNotFound
	}
	v.ResourceName = target.Name
	switch s.Right {
	case "J.default":
		v.Changed = !target.Default
		return nil
	case "J.delete_workflow":
		used, err := u.Issues.StateInUse(ctx, target.ID)
		if err != nil {
			return err
		}
		if used {
			return domain.ErrStateInUse
		}
		if target.Default {
			return domain.ErrStateDefault
		}
	case "J.update_workflow":
		if err := domain.CheckStatePatch(s.StatePatch()); err != nil {
			return err
		}
		if s.Group == "" || s.Group == string(target.Group) {
			return nil
		}
	default:
		return shared.ErrNotVisible
	}
	left := 0
	for _, st := range states {
		if st.ID != target.ID && st.Group == target.Group {
			left++
		}
	}
	return domain.CheckGroupKept(left)
}
func adminLabel(s AdminCommand, v *AdminView, labels []domain.Label) error {
	var target, parent *domain.Label
	for i, l := range labels {
		if l.ID == s.Resource {
			target = &labels[i]
		} else if s.Name != "" && strings.EqualFold(l.Name, s.Name) {
			return domain.ErrLabelNameTaken
		}
		if l.ID == s.Parent {
			parent = &labels[i]
		}
		if l.ParentID != nil && *l.ParentID == s.Resource {
			v.Labels = append(v.Labels, l.ID)
		}
	}
	if s.Right != "J.create_workflow" {
		if target == nil {
			return domain.ErrLabelNotFound
		}
		v.ResourceName = target.Name
	}
	if s.Parent != uuid.Nil() {
		if err := domain.CheckParent(s.Resource, s.Project, parent, len(v.Labels) > 0); err != nil {
			return err
		}
	}
	switch s.Right {
	case "J.create_workflow":
		return domain.CheckNewLabel(s.NewLabel())
	case "J.update_workflow":
		return domain.CheckLabelPatch(s.LabelPatch())
	case "J.delete_workflow":
		v.Labels = append(v.Labels, s.Resource)
		return nil
	}
	return shared.ErrNotVisible
}

// Public visibility permits a membership request. It does not permit a
// project-wide dictionary or member snapshot.
func (u AdminPreview) self(ctx context.Context, s AdminCommand, actor shared.Actor, g shared.Grant) (AdminView, error) {
	p, found, err := u.Projects.GetProject(ctx, s.Project, actor.UserID)
	if err != nil {
		return AdminView{}, err
	}
	if !found || p.WorkspaceID != s.Workspace || p.ArchivedAt != nil {
		return AdminView{}, shared.ErrNotVisible
	}
	v := AdminView{Name: p.Name, Identifier: p.Identifier, Changed: true, Stamp: adminDigest(s, p.ID, p.Identifier, p.Name, p.Network, p.MemberRole, p.UpdatedAt)}
	switch s.Right {
	case "J.join":
		if p.MemberRole != nil || p.Network != domain.NetworkPublic || !domain.CanJoin(g.WorkspaceRole) {
			return AdminView{}, shared.ErrNotVisible
		}
		m, err := u.Projects.Memberships(ctx, s.Project, []uuid.UUID{actor.UserID})
		if err != nil {
			return AdminView{}, err
		}
		var old *shared.Role
		if prior, found := m[actor.UserID]; found {
			old = &prior.Role
		}
		v.JoinRole = domain.JoinRole(old, g.WorkspaceRole)
		v.Stamp = adminDigest(v.Stamp, m, v.JoinRole)
	case "J.leave":
		if p.MemberRole == nil {
			return AdminView{}, shared.ErrNotVisible
		}
		if *p.MemberRole == shared.RoleAdmin {
			ok, err := u.Projects.HasOtherAdmin(ctx, p.ID, actor.UserID)
			if err != nil {
				return AdminView{}, err
			}
			if !ok {
				return AdminView{}, domain.ErrSoleAdmin
			}
		}

	}
	return v, nil
}
