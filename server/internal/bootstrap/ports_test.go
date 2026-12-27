package bootstrap

import (
	"context"
	"errors"
	"fmt"
	"maps"
	"slices"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/access"
	identityapp "github.com/open-nerve/NerveProject/server/internal/modules/identity/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/issue"
	"github.com/open-nerve/NerveProject/server/internal/modules/project"
	"github.com/open-nerve/NerveProject/server/internal/modules/workspace"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// fakeIdentityAccounts answers the states it holds, by id and by address, and
// records what it was asked.
type fakeIdentityAccounts struct {
	states []identityapp.AccountState
	err    error
	asked  []string
}

func (f *fakeIdentityAccounts) ShareAccount(_ context.Context, id uuid.UUID) (identityapp.AccountState, bool, error) {
	f.asked = append(f.asked, "id "+id.String())
	i := slices.IndexFunc(f.states, func(s identityapp.AccountState) bool { return s.ID == id })
	if i < 0 {
		return identityapp.AccountState{}, false, f.err
	}
	return f.states[i], true, f.err
}

func (f *fakeIdentityAccounts) ShareAccountByEmail(_ context.Context, email string) (identityapp.AccountState, bool, error) {
	f.asked = append(f.asked, "email "+email)
	i := slices.IndexFunc(f.states, func(s identityapp.AccountState) bool { return s.Email == email })
	if i < 0 {
		return identityapp.AccountState{}, false, f.err
	}
	return f.states[i], true, f.err
}

// workspaceAccounts hands workspace identity's answer to the same question:
// the account asked for, its state converted, found and the error as they
// came.
func TestWorkspaceAccountsConvertsIdentitysAnswer(t *testing.T) {
	t.Parallel()
	alice := identityapp.AccountState{ID: uuid.NewV7(), Email: "alice@corp.com", Active: true}
	bob := identityapp.AccountState{ID: uuid.NewV7(), Email: "bob@corp.com", Active: false}
	fake := &fakeIdentityAccounts{states: []identityapp.AccountState{alice, bob}}
	a := workspaceAccounts{accounts: fake}
	ctx := context.Background()

	type answer struct {
		state workspace.AccountState
		found bool
	}
	var got []answer
	for _, id := range []uuid.UUID{alice.ID, bob.ID, uuid.NewV7()} {
		s, found, err := a.ShareAccount(ctx, id)
		if err != nil {
			t.Fatal(err)
		}
		got = append(got, answer{s, found})
	}
	for _, email := range []string{"bob@corp.com", "carol@corp.com"} {
		s, found, err := a.ShareAccountByEmail(ctx, email)
		if err != nil {
			t.Fatal(err)
		}
		got = append(got, answer{s, found})
	}
	want := []answer{
		{workspace.AccountState{ID: alice.ID, Email: "alice@corp.com", Active: true}, true},
		{workspace.AccountState{ID: bob.ID, Email: "bob@corp.com", Active: false}, true},
		{},
		{workspace.AccountState{ID: bob.ID, Email: "bob@corp.com", Active: false}, true},
		{},
	}
	if !slices.Equal(got, want) {
		t.Errorf("answers = %+v, want %+v", got, want)
	}
	if len(fake.asked) != 5 || fake.asked[0] != "id "+alice.ID.String() || fake.asked[3] != "email bob@corp.com" {
		t.Errorf("identity was asked %q", fake.asked)
	}

	failure := errors.New("connection reset")
	fake.err = failure
	if _, _, err := a.ShareAccount(ctx, alice.ID); !errors.Is(err, failure) {
		t.Errorf("ShareAccount() = %v, want %v", err, failure)
	}
	if _, _, err := a.ShareAccountByEmail(ctx, "alice@corp.com"); !errors.Is(err, failure) {
		t.Errorf("ShareAccountByEmail() = %v, want %v", err, failure)
	}
}

// workspaceProfiles asks identity for the ids workspace asks for and hands
// over each profile, every field converted, in identity's order; an error
// as it came, without profiles.
func TestWorkspaceProfilesConvertsIdentitysAnswer(t *testing.T) {
	t.Parallel()
	alice := identityapp.PublicProfile{ID: uuid.NewV7(), Email: "alice@corp.com", FirstName: "Alice", LastName: "Liddell", DisplayName: "al"}
	bob := identityapp.PublicProfile{ID: uuid.NewV7(), Email: "bob@corp.com", DisplayName: "bob"}
	fake := &fakeIdentityProfiles{profiles: []identityapp.PublicProfile{alice, bob}}
	p := workspaceProfiles{profiles: fake}
	ids := []uuid.UUID{bob.ID, uuid.NewV7(), alice.ID}

	got, err := p.PublicProfiles(context.Background(), ids)

	want := []workspace.PublicProfile{
		{ID: alice.ID, Email: "alice@corp.com", FirstName: "Alice", LastName: "Liddell", DisplayName: "al"},
		{ID: bob.ID, Email: "bob@corp.com", DisplayName: "bob"},
	}
	if err != nil || !slices.Equal(got, want) {
		t.Errorf("PublicProfiles() = %+v, %v; want %+v", got, err, want)
	}
	if len(fake.asked) != 1 || !slices.Equal(fake.asked[0], ids) {
		t.Errorf("identity was asked %v, want %v", fake.asked, ids)
	}
	failure := errors.New("connection reset")
	fake.err = failure
	if got, err := p.PublicProfiles(context.Background(), ids); !errors.Is(err, failure) || got != nil {
		t.Errorf("PublicProfiles() = %+v, %v; want no profiles and %v", got, err, failure)
	}
}

// fakeWorkspaceDirectory answers the workspaces it holds by slug, or by the
// id names gives a slug, and records what it was asked: "read" without a
// lock, "share" with one, "share by id" by the id's name.
type fakeWorkspaceDirectory struct {
	workspaces map[string]workspace.DirectoryEntry
	names      map[uuid.UUID]string
	err        error
	asked      []string
}

func (f *fakeWorkspaceDirectory) WorkspaceBySlug(_ context.Context, slug string) (workspace.DirectoryEntry, bool, error) {
	f.asked = append(f.asked, "read "+slug)
	w, found := f.workspaces[slug]
	return w, found, f.err
}

func (f *fakeWorkspaceDirectory) ShareWorkspaceBySlug(_ context.Context, slug string) (workspace.DirectoryEntry, bool, error) {
	f.asked = append(f.asked, "share "+slug)
	w, found := f.workspaces[slug]
	return w, found, f.err
}

func (f *fakeWorkspaceDirectory) ShareWorkspaceByID(_ context.Context, id uuid.UUID) (workspace.DirectoryEntry, bool, error) {
	f.asked = append(f.asked, "share by id "+f.names[id])
	w, found := f.workspaces[f.names[id]]
	return w, found, f.err
}

// projectWorkspaces hands project workspace's answer to the same question,
// through the same lock or without one, by slug or by id: the workspace
// converted, found and the error as they came.
func TestProjectWorkspacesConvertsWorkspacesAnswer(t *testing.T) {
	t.Parallel()
	acme := workspace.DirectoryEntry{ID: uuid.NewV7(), Timezone: "Asia/Shanghai"}
	ids := map[string]uuid.UUID{"acme": acme.ID, "gone": uuid.NewV7()}
	fake := &fakeWorkspaceDirectory{workspaces: map[string]workspace.DirectoryEntry{"acme": acme},
		names: map[uuid.UUID]string{ids["acme"]: "acme", ids["gone"]: "gone"}}
	d := projectWorkspaces{directory: fake}
	ctx := context.Background()
	want := project.Workspace{ID: acme.ID, Timezone: "Asia/Shanghai"}

	for name, find := range map[string]func(context.Context, string) (project.Workspace, bool, error){
		"share": d.ShareWorkspaceBySlug, "read": d.WorkspaceBySlug,
		"share by id": func(ctx context.Context, slug string) (project.Workspace, bool, error) {
			return d.ShareWorkspaceByID(ctx, ids[slug])
		},
	} {
		fake.asked, fake.err = nil, nil
		if w, found, err := find(ctx, "acme"); err != nil || !found || w != want {
			t.Errorf("%s acme = %+v, %v, %v; want %+v, found", name, w, found, err, want)
		}
		if w, found, err := find(ctx, "gone"); err != nil || found || w != (project.Workspace{}) {
			t.Errorf("%s gone = %+v, %v, %v; want not found", name, w, found, err)
		}
		if want := []string{name + " acme", name + " gone"}; !slices.Equal(fake.asked, want) {
			t.Errorf("workspace was asked %q, want %q", fake.asked, want)
		}
		failure := errors.New("connection reset")
		fake.err = failure
		if _, _, err := find(ctx, "acme"); !errors.Is(err, failure) {
			t.Errorf("%s = %v, want %v", name, err, failure)
		}
	}
}

// fakeProjectAccess answers the facts it holds by project, and records what
// it was asked.
type fakeProjectAccess struct {
	facts map[uuid.UUID]project.AccessFacts
	err   error
	asked []string
}

func (f *fakeProjectAccess) ProjectFacts(_ context.Context, projectID, userID uuid.UUID) (project.AccessFacts, bool, error) {
	f.asked = append(f.asked, projectID.String()+" "+userID.String())
	p, found := f.facts[projectID]
	return p, found, f.err
}

// accessProjects hands access project's answer to the same question: the
// facts converted, found and the error as they came.
func TestAccessProjectsConvertsProjectsAnswer(t *testing.T) {
	t.Parallel()
	web, acme, alice := uuid.NewV7(), uuid.NewV7(), uuid.NewV7()
	fake := &fakeProjectAccess{facts: map[uuid.UUID]project.AccessFacts{web: {WorkspaceID: acme, Public: true, Member: true, Role: 5,
		GuestViewAll: true}}}
	a := accessProjects{projects: fake}
	ctx := context.Background()

	f, found, err := a.ProjectFacts(ctx, web, alice)
	if want := (access.ProjectFacts{WorkspaceID: acme, Public: true, Member: true, Role: 5, GuestViewAll: true}); err != nil || !found || f != want {
		t.Errorf("ProjectFacts(web) = %+v, %v, %v; want %+v, found", f, found, err, want)
	}
	gone := uuid.NewV7()
	if f, found, err := a.ProjectFacts(ctx, gone, alice); err != nil || found || f != (access.ProjectFacts{}) {
		t.Errorf("ProjectFacts(gone) = %+v, %v, %v; want not found", f, found, err)
	}
	if want := []string{web.String() + " " + alice.String(), gone.String() + " " + alice.String()}; !slices.Equal(fake.asked, want) {
		t.Errorf("project was asked %q, want %q", fake.asked, want)
	}
	failure := errors.New("connection reset")
	fake.err = failure
	if _, _, err := a.ProjectFacts(ctx, web, alice); !errors.Is(err, failure) {
		t.Errorf("ProjectFacts() = %v, want %v", err, failure)
	}
}

// fakeIssueProjects answers the ports of project issue uses, of one project, web,
// and records each question; err, when set, is every answer's failure.
type fakeIssueProjects struct {
	deleted        map[uuid.UUID]time.Time
	deletedIDs     []uuid.UUID
	deletedContext context.Context
	listProjectAnswers
	historical          []project.HistoricalIssueProject
	historicalWorkspace uuid.UUID
	historicalActor     uuid.UUID
	historicalContext   context.Context
	mentionProject      uuid.UUID
	mentionIDs          []uuid.UUID
	mentionMembers      []project.IssueMemberVisibility
	web                 uuid.UUID
	locked              project.ProjectFacts
	askedContext        context.Context
	intakeOn, intakeIDs []uuid.UUID
	states              []project.IssueState
	labels              []project.IssueLabel
	roles               map[uuid.UUID]shared.Role
	identifiers         []project.IssueProjectIdentifier
	err                 error
	asked               []string
}

// provided is project's Provide, every port of it this fake.
func (f *fakeIssueProjects) provided() project.Provided {
	return project.Provided{Projects: askedProjects(f.byID), Members: f, Catalogs: f, Directory: f, IssueNumbers: f}
}

func (f *fakeIssueProjects) byID(ctx context.Context, what string, ids []uuid.UUID) (map[uuid.UUID]project.ProjectFacts, error) {
	f.asked, f.askedContext = append(f.asked, fmt.Sprint(what, " ", ids)), ctx
	if !slices.Contains(ids, f.web) {
		return nil, f.err
	}
	return map[uuid.UUID]project.ProjectFacts{f.web: f.locked}, f.err
}

func (f *fakeIssueProjects) NextIssueSequence(context.Context, uuid.UUID) (int, error) {
	f.asked = append(f.asked, "next")
	return 7, f.err
}

func (f *fakeIssueProjects) IssueStates(_ context.Context, id uuid.UUID) ([]project.IssueState, error) {
	f.asked = append(f.asked, "states "+id.String())
	return f.states, f.err
}

func (f *fakeIssueProjects) IssueLabels(_ context.Context, _ uuid.UUID, ids []uuid.UUID) ([]project.IssueLabel, error) {
	f.asked = append(f.asked, fmt.Sprint("labels ", ids))
	return f.labels, f.err
}

func (f *fakeIssueProjects) Roles(_ context.Context, id uuid.UUID, ids []uuid.UUID) (map[uuid.UUID]shared.Role, error) {
	f.asked = append(f.asked, fmt.Sprint("roles ", id, " ", ids))
	return f.roles, f.err
}

// issueProjects hands issue project's answers to the same questions: the
// locked project, each state and each label converted, every field; the
// workspace, the number and the roles as they came; found and the error as
// they came, and no state or label with an error. And the asset path's
// project, converted, every field: its archive and its intake toggle,
// neither dropped (M7 P2c spec 2.4), found and the error as they came.
func TestIssueProjectsConvertsProjectsAnswers(t *testing.T) {
	t.Parallel()
	web, acme, ann, bug, ui := uuid.NewV7(), uuid.NewV7(), uuid.NewV7(), uuid.NewV7(), uuid.NewV7()
	backlog := project.IssueState{ID: uuid.NewV7(), Name: "Backlog", Group: "backlog", Default: true}
	done := project.IssueState{ID: uuid.NewV7(), Name: "Done", Group: "completed"}
	fake := &fakeIssueProjects{web: web, locked: project.ProjectFacts{ID: web, WorkspaceID: acme, Archived: true, DefaultAssigneeID: &ann, Identifier: "WEB", ArchiveIn: 9, IntakeView: true},
		states: []project.IssueState{backlog, done}, labels: []project.IssueLabel{{ID: bug, Name: "Bug"}, {ID: ui, Name: "UI"}},
		roles: map[uuid.UUID]shared.Role{ann: shared.RoleMember}}
	p := newIssueProjects(fake.provided())
	ctx := context.Background()

	if w, found, err := p.Find(ctx, web); err != nil || !found || w != acme {
		t.Errorf("Find() = %s, %v, %v; want acme, found", w, found, err)
	}
	if l, found, err := p.Lock(ctx, web); err != nil || !found ||
		l != (issue.LockedProject{WorkspaceID: acme, Archived: true, DefaultAssigneeID: &ann, Identifier: "WEB", ArchiveIn: 9, IntakeView: true}) {
		t.Errorf("Lock() = %+v, %v, %v; want web as locked, found", l, found, err)
	}
	other := uuid.NewV7()
	if _, found, _ := p.Lock(ctx, other); found {
		t.Error("Lock() of another project found it")
	}
	if l, err := p.LockMany(ctx, []uuid.UUID{acme, web}); err != nil || !maps.Equal(l, map[uuid.UUID]issue.LockedProject{web: {WorkspaceID: acme,
		Archived: true, DefaultAssigneeID: &ann, Identifier: "WEB", ArchiveIn: 9, IntakeView: true}}) {
		t.Errorf("LockMany() = %+v, %v; want web as locked", l, err)
	}
	if n, err := p.Next(ctx, web); err != nil || n != 7 {
		t.Errorf("Next() = %d, %v; want 7", n, err)
	}
	want := []issue.StateRef{{ID: backlog.ID, Name: "Backlog", Group: "backlog", Default: true}, {ID: done.ID, Name: "Done", Group: "completed"}}
	if got, err := p.States(ctx, web); err != nil || !slices.Equal(got, want) {
		t.Errorf("States() = %+v, %v; want %+v", got, err, want)
	}
	if got, err := p.Labels(ctx, web, []uuid.UUID{bug, ui}); err != nil || !slices.Equal(got, []issue.LabelRef{{ID: bug, Name: "Bug"}, {ID: ui, Name: "UI"}}) {
		t.Errorf("Labels() = %+v, %v; want Bug and UI", got, err)
	}
	if got, err := p.Roles(ctx, web, []uuid.UUID{ann}); err != nil || !maps.Equal(got, fake.roles) {
		t.Errorf("Roles() = %v, %v; want ann's", got, err)
	}
	if want := []string{fmt.Sprint("find ", []uuid.UUID{web}), fmt.Sprint("lock ", []uuid.UUID{web}), fmt.Sprint("lock ", []uuid.UUID{other}),
		fmt.Sprint("lock ", []uuid.UUID{acme, web}), "next", "states " + web.String(),
		fmt.Sprint("labels ", []uuid.UUID{bug, ui}), fmt.Sprint("roles ", web, " ", []uuid.UUID{ann})}; !slices.Equal(fake.asked, want) {
		t.Errorf("project was asked %q, want %q", fake.asked, want)
	}

	failure := errors.New("connection reset")
	fake.err = failure
	if got, err := p.States(ctx, web); !errors.Is(err, failure) || got != nil {
		t.Errorf("States() = %+v, %v; want no states and %v", got, err, failure)
	}
	if got, err := p.Labels(ctx, web, nil); !errors.Is(err, failure) || got != nil {
		t.Errorf("Labels() = %+v, %v; want no labels and %v", got, err, failure)
	}
	if got, err := p.LockMany(ctx, []uuid.UUID{web}); !errors.Is(err, failure) || got != nil {
		t.Errorf("LockMany() = %+v, %v; want no projects and %v", got, err, failure)
	}
	for name, call := range map[string]func() error{
		"Find":  func() error { _, _, err := p.Find(ctx, web); return err },
		"Lock":  func() error { _, _, err := p.Lock(ctx, web); return err },
		"Next":  func() error { _, err := p.Next(ctx, web); return err },
		"Roles": func() error { _, err := p.Roles(ctx, web, nil); return err },
	} {
		if err := call(); !errors.Is(err, failure) {
			t.Errorf("%s() = %v, want %v", name, err, failure)
		}
	}

	t.Run("the asset path's project", func(t *testing.T) {
		ctx, cancel := context.WithCancel(context.Background())
		defer cancel()
		for _, answer := range []project.ProjectFacts{{Archived: true}, {IntakeView: true}} {
			f := &fakeIssueProjects{web: web, locked: answer}
			p := newIssueProjects(f.provided())
			want := issue.AssetProject{Archived: answer.Archived, IntakeView: answer.IntakeView}
			if got, found, err := p.AssetProject(ctx, web); err != nil || !found || got != want || f.askedContext != ctx {
				t.Errorf("AssetProject() = %+v, %v, %v in %v; want %+v, found", got, found, err, f.askedContext, want)
			}
			if _, found, err := p.AssetProject(ctx, acme); err != nil || found {
				t.Errorf("AssetProject() of another project = %v, %v; want not found", found, err)
			}
		}
		f := &fakeIssueProjects{web: web, err: failure}
		if _, _, err := newIssueProjects(f.provided()).AssetProject(ctx, web); !errors.Is(err, failure) {
			t.Errorf("AssetProject() = %v, want %v", err, failure)
		}
	})
}

// issueProfiles asks identity for the ids issue asks for and hands over
// each account's display name, by account; an error as it came, without
// names.
func TestIssueProfilesConvertsIdentitysAnswer(t *testing.T) {
	t.Parallel()
	alice := identityapp.PublicProfile{ID: uuid.NewV7(), Email: "alice@corp.com", FirstName: "Alice", DisplayName: "al"}
	bob := identityapp.PublicProfile{ID: uuid.NewV7(), Email: "bob@corp.com", DisplayName: "bob"}
	fake := &fakeIdentityProfiles{profiles: []identityapp.PublicProfile{alice, bob}}
	p := issueProfiles{profiles: fake}
	ids := []uuid.UUID{bob.ID, uuid.NewV7(), alice.ID}

	got, err := p.DisplayNames(context.Background(), ids)
	if want := map[uuid.UUID]string{alice.ID: "al", bob.ID: "bob"}; err != nil || !maps.Equal(got, want) {
		t.Errorf("DisplayNames() = %v, %v; want %v", got, err, want)
	}
	if len(fake.asked) != 1 || !slices.Equal(fake.asked[0], ids) {
		t.Errorf("identity was asked %v, want %v", fake.asked, ids)
	}
	failure := errors.New("connection reset")
	fake.err = failure
	if got, err := p.DisplayNames(context.Background(), ids); !errors.Is(err, failure) || got != nil {
		t.Errorf("DisplayNames() = %v, %v; want no names and %v", got, err, failure)
	}
}

func (f *fakeIssueProjects) IssueMentionMembers(ctx context.Context, id uuid.UUID, ids []uuid.UUID) ([]project.IssueMemberVisibility, error) {
	f.mentionProject, f.mentionIDs = id, slices.Clone(ids)
	return f.mentionMembers, f.err
}
func TestIssueMentionMembersConversion(t *testing.T) {
	t.Parallel()
	projectID, memberID := uuid.NewV7(), uuid.NewV7()
	f := &fakeIssueProjects{mentionMembers: []project.IssueMemberVisibility{{ID: memberID, Role: shared.RoleGuest, OwnOnly: true}}}
	p := newIssueProjects(f.provided())
	got, err := p.MentionMembers(context.Background(), projectID, []uuid.UUID{memberID})
	if err != nil || !slices.Equal(got, []issue.MemberVisibility{{ID: memberID, Role: shared.RoleGuest, OwnOnly: true}}) || f.mentionProject != projectID || !slices.Equal(f.mentionIDs, []uuid.UUID{memberID}) {
		t.Fatal(got, err, f.mentionProject, f.mentionIDs)
	}
	f.err = errors.New("disk full")
	got, err = p.MentionMembers(context.Background(), projectID, nil)
	if err != f.err || got != nil {
		t.Fatal(got, err)
	}
}

func (f *fakeIssueProjects) HistoricalIssueProjects(ctx context.Context, workspaceID, actorID uuid.UUID) ([]project.HistoricalIssueProject, error) {
	f.historicalContext, f.historicalWorkspace, f.historicalActor = ctx, workspaceID, actorID
	return f.historical, f.err
}

func (f *fakeIssueProjects) UndeletedIDs(ctx context.Context, wid uuid.UUID) ([]uuid.UUID, error) {
	f.asked = append(f.asked, fmt.Sprint("undeleted ", wid))
	return []uuid.UUID{f.web}, f.err
}

// Wrong directory selection or altered ids
// would change the requests and results seen by these consumer ports.
func TestIssueDraftDirectoryPorts(t *testing.T) {
	t.Parallel()
	wid, pid := uuid.NewV7(), uuid.NewV7()
	f := &fakeIssueProjects{web: pid, locked: project.ProjectFacts{WorkspaceID: wid}}
	p := newIssueProjects(f.provided())
	ctx := context.Background()
	ids, err := p.UndeletedIDs(ctx, wid)
	if err != nil || !slices.Equal(ids, []uuid.UUID{pid}) {
		t.Fatalf("ids=%v err=%v", ids, err)
	}
	rows, err := p.ShareMany(ctx, []uuid.UUID{pid})
	if err != nil || !maps.Equal(rows, map[uuid.UUID]uuid.UUID{pid: wid}) {
		t.Fatalf("rows=%v err=%v", rows, err)
	}
	if want := []string{fmt.Sprint("undeleted ", wid), fmt.Sprint("share ", []uuid.UUID{pid})}; !slices.Equal(f.asked, want) {
		t.Fatalf("calls=%v want=%v", f.asked, want)
	}
	f.err = errors.New("offline")
	if _, err := p.UndeletedIDs(ctx, wid); !errors.Is(err, f.err) {
		t.Fatal(err)
	}
	if _, err := p.ShareMany(ctx, nil); !errors.Is(err, f.err) {
		t.Fatal(err)
	}
	dir := &fakeWorkspaceDirectory{names: map[uuid.UUID]string{wid: "acme"}, workspaces: map[string]workspace.DirectoryEntry{"acme": {ID: wid}}}
	w := workspaceIDs{directory: dir}
	found, err := w.ShareWorkspaceByID(ctx, wid)
	if err != nil || !found || !slices.Equal(dir.asked, []string{"share by id acme"}) {
		t.Fatalf("found=%v err=%v calls=%v", found, err, dir.asked)
	}
	found, err = w.ShareWorkspaceByID(ctx, uuid.NewV7())
	if err != nil || found {
		t.Fatalf("missing: %v %v", found, err)
	}
	dir.err = errors.New("offline")
	if _, err := w.ShareWorkspaceByID(ctx, wid); !errors.Is(err, dir.err) {
		t.Fatal(err)
	}
}

func (f *fakeIssueProjects) UndeletedProjectIDs(ctx context.Context) ([]uuid.UUID, error) {
	f.asked = append(f.asked, "all undeleted")
	return []uuid.UUID{f.web}, f.err
}

func (f *fakeIssueProjects) DeletedAt(ctx context.Context, ids []uuid.UUID) (map[uuid.UUID]time.Time, error) {
	f.deletedIDs, f.deletedContext = ids, ctx
	return f.deleted, f.err
}

// Deletion ownership needs exact times and the original error, not a synthetic
// zero timestamp or an empty-success conversion at the module boundary.
func TestIssueProjectsDeletedAt(t *testing.T) {
	t.Parallel()
	id := uuid.NewV7()
	at := time.Date(2026, 10, 28, 1, 2, 3, 123456000, time.FixedZone("offset", 3600))
	f := &fakeIssueProjects{deleted: map[uuid.UUID]time.Time{id: at}}
	type deletionContextKey struct{}
	ctx := context.WithValue(context.Background(), deletionContextKey{}, "transaction")
	got, err := newIssueProjects(f.provided()).DeletedAt(ctx, []uuid.UUID{id})
	if err != nil || !maps.Equal(got, f.deleted) || f.deletedContext != ctx || !slices.Equal(f.deletedIDs, []uuid.UUID{id}) {
		t.Fatal(got, err, f.deletedIDs)
	}
	f.err = errors.New("deletion directory unavailable")
	if _, err := newIssueProjects(f.provided()).DeletedAt(ctx, nil); err != f.err {
		t.Fatal("original error lost", err)
	}
}

// IntakeOn is project's answer: intakeOn, or its error, which has none.
func (f *fakeIssueProjects) IntakeOn(ctx context.Context, ids []uuid.UUID) ([]uuid.UUID, error) {
	f.askedContext, f.intakeIDs = ctx, slices.Clone(ids)
	if f.err != nil {
		return nil, f.err
	}
	return f.intakeOn, nil
}

func (f *fakeIssueProjects) VisibleIssueProjects(ctx context.Context, wid, actor uuid.UUID) ([]project.VisibleIssueProject, error) {
	f.visibleCtx, f.workspace, f.actor = ctx, wid, actor
	return f.visible, f.err
}

func (f *fakeIssueProjects) IssueListStates(ctx context.Context, pids []uuid.UUID) ([]project.IssueState, error) {
	f.statesCtx, f.stateProjects = ctx, slices.Clone(pids)
	return f.listStates, f.err
}

func (f *fakeIssueProjects) IssueListLabels(ctx context.Context, pids []uuid.UUID) ([]project.IssueLabel, error) {
	f.labelsCtx, f.labelProjects = ctx, slices.Clone(pids)
	return f.listLabels, f.err
}

// ProjectIdentifiers answers fakeIssueProjects' identifiers, of whatever
// workspace it is asked.
func (f *fakeIssueProjects) ProjectIdentifiers(_ context.Context, workspaceID uuid.UUID) ([]project.IssueProjectIdentifier, error) {
	f.asked = append(f.asked, "identifiers "+workspaceID.String())
	return f.identifiers, f.err
}
