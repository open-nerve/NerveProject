package bootstrap

import (
	"context"
	"net/http"
	"testing"
	"time"
	"uuid"

	issuepg "github.com/open-nerve/NerveProject/server/internal/modules/issue/adapter/postgres"
	issueapp "github.com/open-nerve/NerveProject/server/internal/modules/issue/app"
	planningpg "github.com/open-nerve/NerveProject/server/internal/modules/planning/adapter/postgres"
	projectpg "github.com/open-nerve/NerveProject/server/internal/modules/project/adapter/postgres"
	workspacepg "github.com/open-nerve/NerveProject/server/internal/modules/workspace/adapter/postgres"
	workspacedomain "github.com/open-nerve/NerveProject/server/internal/modules/workspace/domain"
	"github.com/open-nerve/NerveProject/server/internal/platform/config"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver/apitest"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
	"github.com/open-nerve/NerveProject/server/migrations"
)

// matrixData is the prepared database, the signing key every app on a copy
// of it shares, each account's access token (accountOf a column), and the
// seeded ids.
type matrixData struct {
	url     string
	keyFile string
	tokens  map[caller]string
	seeded  seeded
}

// config is the configuration of an app on the database at url.
func (d matrixData) config(t *testing.T, url string, change func(*config.Config)) config.Config {
	t.Helper()
	cfg := testConfig(t, url, false)
	cfg.Auth.JWT.PrivateKeyFile = d.keyFile
	if change != nil {
		change(&cfg)
	}
	return cfg
}

// prepareMatrix fills a database for the matrix. Through the API, each of
// matrixAccounts, registered for its token and its id. Through the
// workspace store, the workspaces and memberships of matrixMemberships,
// with the ids newSeeded named, and acme's admin's display settings;
// other's admin and removed member are there so that a role read in the
// wrong workspace lets either into acme. Through the project store, the
// projects, project memberships, states and labels of matrixProjects,
// matrixProjectMembers, matrixStates and matrixLabels; through the project
// store, each project's cycles and modules turned on, and acme's public
// and private projects' intake (intakeOn) and acme's public project's
// views (viewsOn), and through the planning store, the cycles of matrixCycles, which have ended, frozen as
// the freeze job freezes them (freezeSeededCycles), and the modules of
// matrixModules, each with its link; through the issue
// store, the work items of seededItems, once guestViewAll shows its guests
// every one (issueSeed), and the relations of seededRelations; through SQL,
// the notifications of matrixNotifications (seedMatrixNotifications);
// through the navigation store, the views of seededViews and
// matrixWorkspaceViews (seedMatrixViews); through SQL, each workspace column's own folder (seedMatrixFavorites);
// through the project store, acme's archived project archived. Through
// both stores, the removed member's removal; then, through the workspace
// store, the invitations of matrixInvitations. Through the project store, the
// memberships P5b's writes end (endings); through SQL, the membership
// states no store makes alone (partingStates). Through the API, gone
// deleted by its admin, which soft-deletes its memberships and its
// project, with its states, labels, work items, relation, notification
// and views, and its admin's folder, with it;
// then the checks that the rows the cells rest on are there
// (preconditions), the states, the labels, the work items and the
// relations among them (seededStates, seededLabels, seededIssues,
// seededRelationRows), the notifications (seededNotificationRows) and
// the views (seededViewRows).
// Everything that connected to the database is closed when it returns, so
// that it can be copied. A -run that leaves out prepare fails here, not
// with a 401 in every cell.
func prepareMatrix(t *testing.T) matrixData {
	t.Helper()
	d := matrixData{url: pgtest.NewDatabase(t), keyFile: writeFile(t, testKeyPEM), tokens: map[caller]string{}, seeded: newSeeded()}
	prepared := t.Run("prepare", func(t *testing.T) {
		contract := apitest.Load(t)
		base := startApp(t, d.config(t, d.url, nil), migrations.FS())
		pool := openPool(t, d.url)
		ids := d.seeded.accounts
		for _, c := range matrixAccounts {
			email := emailOf(c)
			d.tokens[c] = registerAccount(t, contract, base, email).AccessToken
			var id uuid.UUID
			if err := pool.QueryRow(context.Background(), "SELECT id FROM users WHERE email = $1", email).Scan(&id); err != nil {
				t.Fatal(err)
			}
			ids[c] = id
		}
		seed := matrixSeed{t: t, store: workspacepg.New(pool), ids: ids, now: time.Now(), workspaces: map[string]uuid.UUID{}}
		s := d.seeded.in(t)
		for _, m := range matrixMemberships {
			if _, created := seed.workspaces[m.slug]; !created {
				seed.workspace(s.workspace(m.slug), m.slug, m.c)
			}
			seed.join(s.membership(m.slug, m.c), m.slug, m.c, m.role)
		}
		tabbed, three := "TABBED", 3
		seed.preferences("acme", callerAdmin, workspacedomain.PreferencesPatch{NavigationControl: &tabbed, NavigationProjectLimit: &three})
		projects := projectSeed{matrixSeed: seed, store: projectpg.New(pool), projects: map[string]uuid.UUID{}}
		for _, p := range matrixProjects {
			projects.project(s.project(p.key), p.key, p.name, p.identifier, p.network)
		}
		for _, pm := range matrixProjectMembers {
			projects.join(s.projectMember(pm.key, pm.c), pm.key, pm.c, pm.role)
		}
		projects.states(s)
		projects.labels(s)
		projects.planningOn()
		projects.intakeOn()
		projects.viewsOn()
		plans := planningpg.New(pool)
		projects.cycles(s, plans)
		freezeSeededCycles(t, pool)
		projects.modules(s, plans)
		projects.moduleLinks(s, plans)
		issues := issueSeed{projectSeed: projects, store: issuepg.New(pool)}
		issues.issues(s)
		issues.relations(s)
		issues.comments(s)
		issues.links(s)
		for _, c := range workspaceColumns {
			key := workspaceOf(c) + "/project"
			if workspaceOf(c) == "acme" {
				key = "acme/public"
			}
			pid := s.project(key)
			_, err := issues.store.InsertDraft(pgtest.Soon(t), issueapp.DraftWrite{ID: s.drafts[workspaceOf(c)+"/"+string(c)], WorkspaceID: s.workspace(workspaceOf(c)), ProjectID: &pid, By: s.account(c), Payload: []byte(`{"name":"private"}`), At: seed.now})
			if err != nil {
				t.Fatal(err)
			}
		}
		seedMatrixNotifications(t, pool, s, seed.now)
		seedMatrixAssets(t, pool, s, seed.now)
		seedMatrixViews(t, pool, s, seed.now)
		seedMatrixFavorites(t, pool, s, seed.now)
		projects.archive("acme/archived")
		projects.removal(s)
		for _, i := range matrixInvitations {
			seed.invite(s.invitation(i.slug, i.email), i.slug, i.email, i.role)
		}
		projects.endings()
		projects.partingStates(pool)
		// The column's caller deletes gone as deleteWorkspace does it: its
		// memberships, invitations and project go with the workspace row, so
		// every cell of the column is asked about a workspace deleted the one
		// way there is. A membership left active in a deleted workspace is
		// ActiveRole's store test (P1).
		if status, body := call(t, contract, http.MethodDelete, base+"/api/v0/workspaces/gone", d.tokens[callerDeleted], ""); status != http.StatusNoContent {
			t.Fatalf("deleting gone = %d %s", status, body)
		}
		projects.preconditions(s)
		projects.seededStates(pool)
		projects.seededLabels(pool, s)
		waitWorkspaceDeletion(t, pool, s.workspace("gone"))
		issues.seededIssues(s)
		issues.seededRelationRows(s)
		issues.seededCommentRows(s)
		issues.seededLinkRows(s)
		seededNotificationRows(t, pool, s)
		seededViewRows(t, pool, s)
	})
	if !prepared {
		t.FailNow()
	}
	if len(d.tokens) != len(matrixAccounts) {
		t.Fatal("prepare did not run: a -run of some cells must select prepare too, e.g. -run 'TestPermissionMatrix/(prepare|getWorkspace)'")
	}
	return d
}
