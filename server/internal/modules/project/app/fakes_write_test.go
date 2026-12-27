package app_test

import (
	"context"
	"encoding/json"
	"fmt"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/project/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/project/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// fakeProject is a project as fakeStore holds it: its workspace, whether it
// is archived, its memberships and its members' display settings by
// account, when it was last written, as stored, and the columns a change
// writes (patched), none, false and zero until one does.
type fakeProject struct {
	workspace uuid.UUID
	archived  bool
	members   map[uuid.UUID]app.Membership
	prefs     map[uuid.UUID]domain.Preferences
	updated   time.Time
	columns   domain.Project
}

// The projects of the writes' tests: acme's web, whose admin is bob, whose
// member is alice and whose guest is carol, dave's membership ended; acme's
// ops, archived, whose admin is bob. Bob has display settings in web
// (bobsTabs), the others none.
var webID, opsID = uuid.NewV7(), uuid.NewV7()

// The memberships of web and ops, by id, the same in every fixture.
var bobInWeb, aliceInWeb, carolInWeb, daveInWeb, bobInOps = uuid.NewV7(), uuid.NewV7(), uuid.NewV7(), uuid.NewV7(), uuid.NewV7()

var bobsTabs = domain.Preferences{Navigation: domain.Navigation{DefaultTab: "modules", HideInMoreMenu: []string{"views"}}, SortOrder: 10, DisplayFilters: domain.DefaultPreferences().DisplayFilters, DisplayProperties: domain.DefaultPreferences().DisplayProperties}

// writeFixture is a write use case's fakes, sharing one log.
type writeFixture struct {
	log        *callLog
	tx         *fakeTx
	store      *fakeStore
	workspaces *fakeWorkspaces
	members    *fakeMembers
	auth       *fakeAuthorizer
	issues     *fakeIssues
	events     *fakeProjectEvents
}

// newWrites is writeFixture with web and ops as stored at now, acme's row
// to lock, no workspace member to lock, and the Authorizer's answers: bob's
// grant in acme, the project's admin; alice's 403, a project member; any
// other caller sees nothing.
func newWrites() *writeFixture {
	log := &callLog{}
	return &writeFixture{log: log, tx: &fakeTx{log: log}, workspaces: &fakeWorkspaces{log: log}, members: &fakeMembers{log: log},
		issues: &fakeIssues{log: log}, events: &fakeProjectEvents{log: log},
		store: &fakeStore{log: log, projects: map[uuid.UUID]*fakeProject{
			webID: {workspace: acme.ID, updated: now, members: map[uuid.UUID]app.Membership{
				bob:   {ID: bobInWeb, Role: shared.RoleAdmin, Active: true},
				alice: {ID: aliceInWeb, Role: shared.RoleMember, Active: true},
				carol: {ID: carolInWeb, Role: shared.RoleGuest, Active: true},
				dave:  {ID: daveInWeb, Role: shared.RoleMember},
			}, prefs: map[uuid.UUID]domain.Preferences{bob: bobsTabs}},
			opsID: {workspace: acme.ID, archived: true, updated: now, members: map[uuid.UUID]app.Membership{
				bob: {ID: bobInOps, Role: shared.RoleAdmin, Active: true},
			}},
		}},
		auth: &fakeAuthorizer{log: log,
			grants: map[grantKey]shared.Grant{{bob, acme.ID}: {WorkspaceRole: shared.RoleMember, ProjectRole: shared.RoleAdmin, ProjectAdmin: true}},
			errs:   map[grantKey]error{{alice, acme.ID}: shared.Forbidden()}},
	}
}

// locks is Locks over the fixture's fakes.
func (f *writeFixture) locks() app.Locks {
	return app.NewLocks(f.store, f.workspaces, f.members, f.auth)
}

// fakeWorkspaces is the workspace module's lock of a workspace's row by its
// id: it logs each call, finds acme unless gone, and fails with err;
// answersAs, when set, is the workspace it answers for acme.
type fakeWorkspaces struct {
	log       *callLog
	gone      bool
	err       error
	answersAs uuid.UUID
}

func (f *fakeWorkspaces) ShareWorkspaceByID(ctx context.Context, id uuid.UUID) (app.Workspace, bool, error) {
	f.log.add(ctx, "ShareWorkspaceByID %s", id)
	if f.err != nil {
		return app.Workspace{}, false, f.err
	}
	if f.gone || id != acme.ID {
		return app.Workspace{}, false, nil
	}
	if f.answersAs != (uuid.UUID{}) {
		return app.Workspace{ID: f.answersAs, Timezone: acme.Timezone}, true, nil
	}
	return acme, true, nil
}

// lockedTo are the calls of Locks on project before its own lock: the
// transaction, the project's workspace, acme's row FOR SHARE.
func lockedTo(project uuid.UUID) []string {
	return []string{"Begin", "FindProject " + project.String(), "ShareWorkspaceByID " + acme.ID.String()}
}

// lockedDecision are the calls of a write on project by user before its
// checks: its locks (the workspace's, the project's FOR NO KEY UPDATE) and
// the decision on action.
func lockedDecision(user, project uuid.UUID, action shared.Action) []string {
	return append(lockedTo(project), "LockProject "+project.String(), fmt.Sprintf("Authorize %s %s on %s/%s", user, action, acme.ID, project))
}

// noProject are the calls of a write on a project that is not there: the
// transaction, the project's workspace, which finds none.
var noProject = []string{"Begin", "FindProject " + uuid.Nil().String()}

// fakeStore is the project store of the writes on a project: it logs each
// call with its arguments, holds the projects by id, writes what it is
// given into them and answers GetProject from them, the time as stored (to
// the microsecond). errs fails a method by its name, after logging the
// call; missing makes GetProject and ListMembers find nothing, as if the
// writes were lost; lowest is each account's least place in his sidebar;
// moved, when set, is the workspace each project's lock reads, as if the
// project had moved there since FindProject read it.
type fakeStore struct {
	log      *callLog
	projects map[uuid.UUID]*fakeProject
	errs     map[string]error
	missing  bool
	lowest   map[uuid.UUID]*float64
	moved    uuid.UUID
	deleted  bool // each project's lock finds nothing, as if it was deleted while the lock waited
	changed  bool // UpdateProject has run
	// readBack is what GetProject answers once UpdateProject has run: err
	// fails it, and gone finds nothing, as if the project was lost.
	readBack struct {
		err  error
		gone bool
	}
	// The reads of a row under a project by its id, a membership's
	// (fakes_member_test.go), a state's (fakes_state_test.go) or a label's
	// (fakes_label_test.go): how many ran, how those after the first answer,
	// and answersAs, when set, the id each answers for the one asked;
	// changedAs, when set, is the id the write of the row answers for the
	// one it wrote (UpdateMemberRole, CreateState, UpdateState,
	// CreateLabel, UpdateLabel).
	rowReadCount int
	reread       rowReads
	answersAs    uuid.UUID
	changedAs    uuid.UUID
}

// rowReads is how a row under a project read again under the locks
// answers: err fails it, gone finds none, as if it was deleted meanwhile,
// and project, when set, is the project it is found in, as if it had moved
// there. A membership's has three more: id, when set, is the id it answers
// for the one asked; role, when set, its role, as if it had been changed
// meanwhile; and ended finds it ended, as if it had been ended meanwhile.
type rowReads struct {
	err     error
	gone    bool
	project uuid.UUID
	id      uuid.UUID
	role    shared.Role
	ended   bool
}

// readRow is a read by its id of a row under a project that a write
// addresses by row, as the fakes of a state and of a label answer it
// (StateByID, LabelByID): logged as name with the id; failing as f.errs
// says; row and ok as stored; the reads after the first, under the locks,
// as f.reread says (err, gone, project); and answering for f.answersAs
// when set. at points into the row at its project and its id.
func readRow[R any](ctx context.Context, f *fakeStore, name string, id uuid.UUID, row R, ok bool,
	at func(*R) (project, rowID *uuid.UUID)) (R, bool, error) {
	var none R
	f.log.add(ctx, "%s %s", name, id)
	f.rowReadCount++
	again := f.rowReadCount > 1
	if err := f.fail(name); err != nil {
		return none, false, err
	}
	if again && f.reread.err != nil {
		return none, false, fmt.Errorf("%s: %w", name, f.reread.err)
	}
	if !ok || (again && f.reread.gone) {
		return none, false, nil
	}
	project, rowID := at(&row)
	if again && f.reread.project != (uuid.UUID{}) {
		*project = f.reread.project
	}
	if f.answersAs != (uuid.UUID{}) {
		*rowID = f.answersAs
	}
	return row, true, nil
}

// rowLocked are the calls of lockRowAndDecide by caller on the row id of project, read by read, up to its decision.
func rowLocked(read string, id, project, caller uuid.UUID, action shared.Action) []string {
	return []string{"Begin", read + " " + id.String(), "ShareWorkspaceByID " + acme.ID.String(), "LockProject " + project.String(),
		read + " " + id.String(), fmt.Sprintf("Authorize %s %s on %s/%s", caller, action, acme.ID, project)}
}

func (f *fakeStore) fail(name string) error {
	if err := f.errs[name]; err != nil {
		return fmt.Errorf("%s: %w", name, err)
	}
	return nil
}

// lock is LockProject and ShareProject, named by method.
func (f *fakeStore) lock(ctx context.Context, method string, id uuid.UUID) (app.ProjectFacts, bool, error) {
	f.log.add(ctx, "%s %s", method, id)
	if err := f.fail(method); err != nil {
		return app.ProjectFacts{}, false, err
	}
	p, ok := f.projects[id]
	if !ok || f.deleted {
		return app.ProjectFacts{}, false, nil
	}
	if f.moved != (uuid.UUID{}) {
		return app.ProjectFacts{WorkspaceID: f.moved, Archived: p.archived}, true, nil
	}
	return app.ProjectFacts{WorkspaceID: p.workspace, Archived: p.archived}, true, nil
}

func (f *fakeStore) LockProject(ctx context.Context, id uuid.UUID) (app.ProjectFacts, bool, error) {
	return f.lock(ctx, "LockProject", id)
}

func (f *fakeStore) ShareProject(ctx context.Context, id uuid.UUID) (app.ProjectFacts, bool, error) {
	return f.lock(ctx, "ShareProject", id)
}

func (f *fakeStore) FindProject(ctx context.Context, id uuid.UUID) (app.ProjectFacts, bool, error) {
	f.log.add(ctx, "FindProject %s", id)
	if err := f.fail("FindProject"); err != nil {
		return app.ProjectFacts{}, false, err
	}
	p, ok := f.projects[id]
	if !ok {
		return app.ProjectFacts{}, false, nil
	}
	return app.ProjectFacts{WorkspaceID: p.workspace, Archived: p.archived}, true, nil
}

func (f *fakeStore) Memberships(ctx context.Context, projectID uuid.UUID, userIDs []uuid.UUID) (map[uuid.UUID]app.Membership, error) {
	f.log.add(ctx, "Memberships %s %v", projectID, userIDs)
	if err := f.fail("Memberships"); err != nil {
		return nil, err
	}
	out := map[uuid.UUID]app.Membership{}
	if p, ok := f.projects[projectID]; ok {
		for _, user := range userIDs {
			if m, ok := p.members[user]; ok {
				out[user] = m
			}
		}
	}
	return out, nil
}

func (f *fakeStore) UpdateProject(ctx context.Context, id uuid.UUID, p domain.ProjectPatch, by uuid.UUID, now time.Time) error {
	patch, _ := json.Marshal(p)
	f.log.add(ctx, "UpdateProject %s %s by %s at %s", id, patch, by, now.Format(timeFormat))
	if err := f.fail("UpdateProject"); err != nil {
		return err
	}
	f.projects[id].updated, f.projects[id].columns, f.changed = now.Truncate(time.Microsecond), patched(f.projects[id].columns, p), true
	return nil
}

// patched is c with the fields p gives written in, as the store's
// UpdateProject writes them; the others keep their values.
func patched(c domain.Project, p domain.ProjectPatch) domain.Project {
	given(&c.Name, p.Name)
	given(&c.Description, p.Description)
	given(&c.Identifier, p.Identifier)
	given(&c.Network, p.Network)
	given(&c.CycleView, p.CycleView)
	given(&c.ModuleView, p.ModuleView)
	given(&c.IssueViewsView, p.IssueViewsView)
	given(&c.IntakeView, p.IntakeView)
	given(&c.GuestViewAllFeatures, p.GuestViewAllFeatures)
	given(&c.ArchiveIn, p.ArchiveIn)
	given(&c.LogoProps, p.LogoProps)
	given(&c.Timezone, p.Timezone)
	if p.SetLead {
		c.LeadID = p.LeadID
	}
	if p.SetDefaultAssignee {
		c.DefaultAssigneeID = p.DefaultAssigneeID
	}
	if p.SetCoverImage {
		c.CoverImageAssetID = p.CoverImageAssetID
	}
	if p.SetCoverBuiltin {
		c.CoverBuiltinID = p.CoverBuiltinID
	}
	return c
}

// given writes value into field when it is given.
func given[T any](field, value *T) {
	if value != nil {
		*field = *value
	}
}

func (f *fakeStore) SetArchived(ctx context.Context, id uuid.UUID, archived bool, by uuid.UUID, now time.Time) error {
	f.log.add(ctx, "SetArchived %s %v by %s at %s", id, archived, by, now.Format(timeFormat))
	if err := f.fail("SetArchived"); err != nil {
		return err
	}
	f.projects[id].archived, f.projects[id].updated = archived, now.Truncate(time.Microsecond)
	return nil
}

// deleting logs a step of a deletion: the workspace, the project, or every
// project of the workspace ("*"), the account and the moment.
func (f *fakeStore) deleting(ctx context.Context, step string, d app.Deletion) error {
	project := "*"
	if d.ProjectID != nil {
		project = d.ProjectID.String()
	}
	f.log.add(ctx, "%s %s/%s by %s at %s", step, d.WorkspaceID, project, d.By, d.Now.Format(timeFormat))
	return f.fail(step)
}

func (f *fakeStore) DeleteProjects(ctx context.Context, d app.Deletion) error {
	return f.deleting(ctx, "DeleteProjects", d)
}

func (f *fakeStore) DeleteProjectMembers(ctx context.Context, d app.Deletion) error {
	return f.deleting(ctx, "DeleteProjectMembers", d)
}

func (f *fakeStore) DeleteProjectPreferences(ctx context.Context, d app.Deletion) error {
	return f.deleting(ctx, "DeleteProjectPreferences", d)
}

func (f *fakeStore) DeleteStates(ctx context.Context, d app.Deletion) error {
	return f.deleting(ctx, "DeleteStates", d)
}

func (f *fakeStore) DeleteLabels(ctx context.Context, d app.Deletion) error {
	return f.deleting(ctx, "DeleteLabels", d)
}

func (f *fakeStore) GetProject(ctx context.Context, id, userID uuid.UUID) (domain.Project, bool, error) {
	f.log.add(ctx, "GetProject %s for %s", id, userID)
	if err := f.fail("GetProject"); err != nil {
		return domain.Project{}, false, err
	}
	if f.changed && f.readBack.err != nil {
		return domain.Project{}, false, f.readBack.err
	}
	p, ok := f.projects[id]
	if !ok || f.missing || f.changed && f.readBack.gone {
		return domain.Project{}, false, nil
	}
	out := p.columns
	out.ID, out.WorkspaceID, out.UpdatedAt = id, p.workspace, p.updated
	if p.archived {
		out.ArchivedAt = &p.updated
	}
	if m, ok := p.members[userID]; ok && m.Active {
		role := m.Role
		out.MemberRole = &role
	}
	return out, true, nil
}
