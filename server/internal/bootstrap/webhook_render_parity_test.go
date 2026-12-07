package bootstrap

import (
	"context"
	"encoding/json"
	"log/slog"
	"net/http"
	"reflect"
	"slices"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/open-nerve/NerveProject/server/internal/modules/identity"
	"github.com/open-nerve/NerveProject/server/internal/modules/webhook"
	webhookdomain "github.com/open-nerve/NerveProject/server/internal/modules/webhook/domain"
	"github.com/open-nerve/NerveProject/server/internal/platform/config"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver/apitest"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
	"github.com/open-nerve/NerveProject/server/internal/platform/ratelimit"
	"github.com/open-nerve/NerveProject/server/internal/shared"
	"github.com/open-nerve/NerveProject/server/migrations"
)

// appRenderer is the render ports of issue, planning and project as the app gives them to the webhook module
// (app_modules.go), and the read-only snapshot a delivery renders in (M8 P2c spec §2.10 step 4, R6): wired as
// newAppWithFactories wires them, its steps before the modules and then the modules in their order (wiring.wire),
// with cfg, on a pool of the app's (postgres.NewPool, which scans times in UTC), so that a test calls the ports
// themselves, for a reader who is no admin too, whom no delivery renders for.
func appRenderer(t *testing.T, cfg config.Config) (webhookRenderer, shared.TxManager) {
	t.Helper()
	must := func(err error) {
		t.Helper()
		if err != nil {
			t.Fatal(err)
		}
	}
	logger := slog.New(slog.DiscardHandler)
	pool, err := postgres.NewPool(t.Context(), cfg.Database)
	must(err)
	t.Cleanup(pool.Close)
	key, err := readSigningKey(cfg.Auth.JWT.PrivateKeyFile)
	must(err)
	keys, err := identity.LoadKeys(key, logger)
	must(err)
	invitations, err := invitationMAC(keys)
	must(err)
	sealer, err := keys.Sealer(webhook.SecretSealerPurpose)
	must(err)
	assets, err := newAssets(t.Context(), cfg.Files, keys, logger)
	must(err)
	t.Cleanup(func() {
		if assets.close != nil {
			if err := assets.close(); err != nil {
				t.Error(err)
			}
		}
	})
	previews, err := newOutbound(cfg, "test")
	must(err)
	hooks, err := newWebhookOutbound(cfg, "test")
	must(err)
	w := &wiring{cfg: cfg, logger: logger, pool: pool, keys: keys, invitations: invitations, assets: assets, limiter: ratelimit.New(time.Now),
		businessClock: newClock(cfg), tx: postgres.NewTxManager(pool, cfg.Database.CommitTimeout), webhookSealer: sealer, webhookOutbound: hooks}
	must(w.wire(previews))
	return webhookRenderer{issues: w.issues.WebhookRenderer(), plans: w.plans.WebhookRenderer(), projects: w.proj.WebhookRenderer()}, w.readTx
}

// parityWorld is a copy of the matrix's prepared database (prepareMatrix) served by the app, and the render ports
// wired on it (appRenderer).
type parityWorld struct {
	d        matrixData
	s        seeded
	contract *apitest.Contract
	base     string
	render   webhookRenderer
	readTx   shared.TxManager
}

// read is the read API's answer to the account of the column c's GET of path: its status and body.
func (p parityWorld) read(t *testing.T, c caller, path string) (int, []byte) {
	t.Helper()
	status, body := call(t, p.contract, http.MethodGet, p.base+path, p.d.tokens[accountOf(c)], "")
	return status, []byte(body)
}

// rendered is the resource of kind id rendered for the account of the column c, in a read-only snapshot of its own,
// as a delivery renders it.
func (p parityWorld) rendered(t *testing.T, c caller, kind webhookdomain.Kind, id uuid.UUID) shared.Rendering {
	t.Helper()
	var got shared.Rendering
	err := p.readTx.WithinTx(pgtest.Soon(t), func(ctx context.Context) error {
		var err error
		got, err = p.render.Render(ctx, p.s.account(accountOf(c)), webhookdomain.Resource{Kind: kind, ID: id})
		return err
	})
	if err != nil {
		t.Fatalf("rendering the %s %s for %s: %v", kind, id, c, err)
	}
	return got
}

// parityResource is a resource the parity compares: its name, kind and id, the path the read API reads it at, and
// pick, which finds it in that answer (a comment in its work item's page), nil for the answer itself.
type parityResource struct {
	name string
	kind webhookdomain.Kind
	id   uuid.UUID
	path string
	pick func(t *testing.T, page []byte, id uuid.UUID) []byte
}

// inPage is the row of id in page, {"data": [...]}, nil when it has none.
func inPage(t *testing.T, page []byte, id uuid.UUID) []byte {
	t.Helper()
	var p struct {
		Data []json.RawMessage `json:"data"`
	}
	if err := json.Unmarshal(page, &p); err != nil {
		t.Fatalf("a page %s: %v", page, err)
	}
	for _, row := range p.Data {
		var r struct {
			ID uuid.UUID `json:"id"`
		}
		if json.Unmarshal(row, &r) == nil && r.ID == id {
			return row
		}
	}
	return nil
}

// differing are the fields of rendered, a delivery's data, that read, the read API's answer, has otherwise or has
// not, a nested object's by its path (intake.duplicate_to_id), sorted.
func differing(prefix string, rendered, read map[string]any) []string {
	var out []string
	for field, v := range rendered {
		other, ok := read[field]
		inner, nested := v.(map[string]any)
		otherInner, otherNested := other.(map[string]any)
		switch {
		case !ok:
			out = append(out, prefix+field+" (not read)")
		case nested && otherNested:
			out = append(out, differing(prefix+field+".", inner, otherInner)...)
		case !reflect.DeepEqual(v, other):
			out = append(out, prefix+field)
		}
	}
	slices.Sort(out)
	return out
}

// compare is the cell of the column c's account and r (M8 design 6.3, M8 P2c spec §2.13, R6): r rendered visible
// exactly when the read API answers it 200, and then each field the two share the same but those want names, which
// the read API sets apart for that reader; never gone, as none of them is deleted since the read; no payload's leak.
func (p parityWorld) compare(t *testing.T, c caller, r parityResource, want []string) {
	t.Helper()
	status, body := p.read(t, c, r.path)
	if status == http.StatusOK && r.pick != nil {
		body = r.pick(t, body, r.id)
	}
	read := status == http.StatusOK && body != nil
	got := p.rendered(t, c, r.kind, r.id)
	switch {
	case got.Seen == shared.RenderGone:
		t.Errorf("%s: rendered gone; want it as the read API answers it, %d", r.name, status)
	case (got.Seen == shared.RenderVisible) != read:
		t.Errorf("%s: rendered visible %t, the read API answers %d; want visible exactly when it answers 200", r.name,
			got.Seen == shared.RenderVisible, status)
	case read:
		leakFree(t, r.name, got.JSON)
		var rendered, answered map[string]any
		if json.Unmarshal(got.JSON, &rendered) != nil || json.Unmarshal(body, &answered) != nil {
			t.Fatalf("%s: rendered %s, read %s; want two objects", r.name, got.JSON, body)
		}
		if diff := differing("", rendered, answered); !slices.Equal(diff, want) {
			t.Errorf("%s: the fields that differ %q; want %q: rendered %s, read %s", r.name, diff, want, got.JSON, body)
		}
	}
}

// parityReaders are the columns' accounts (accountOf), each once, by its first column: the readers of a table.
func parityReaders(columns []caller) []caller {
	var out []caller
	seen := map[caller]bool{}
	for _, c := range columns {
		if a := accountOf(c); !seen[a] {
			seen[a] = true
			out = append(out, c)
		}
	}
	return out
}

// parityFixture puts, on the copy at pool, the work items the read rules branch on (M8 P2c spec §2.13, re-106 m13)
// among acme's public project's: PM's own archived, in Done; the guest's own under acme's admin's Seeded; and the
// workspace admin who is a guest's own in the intake, a duplicate of Seeded. A reader who sees only his own work items
// there reads neither Seeded through his own (hideParents, intakeSeen); a delivery gives its stored id (M8 design
// 3.2).
func parityFixture(t *testing.T, pool *pgxpool.Pool, s seeded) {
	t.Helper()
	public := "acme/public"
	seed, admins := s.issue(public, matrixIssue), s.issue(public, "Admin guest's")
	for _, step := range []struct {
		sql  string
		args []any
	}{
		{"UPDATE issues SET state_id = $2, archived_at = now() WHERE id = $1", []any{s.issue(public, "Member's"), s.state(public, "Done")}},
		{"UPDATE issues SET parent_id = $2 WHERE id = $1", []any{s.issue(public, "Guest's"), seed}},
		{"UPDATE issues SET state_id = $2 WHERE id = $1", []any{admins, s.state(public, "Triage")}},
		{`INSERT INTO intake_issues (id, workspace_id, project_id, issue_id, status, duplicate_to_id, created_by_id, updated_by_id)
			SELECT $2, workspace_id, project_id, id, 'duplicate', $3, created_by_id, created_by_id FROM issues WHERE id = $1`,
			[]any{admins, uuid.NewV7(), seed}},
	} {
		if tag, err := pool.Exec(pgtest.Soon(t), step.sql, step.args...); err != nil || tag.RowsAffected() != 1 {
			t.Fatalf("%s: %v, %d rows", step.sql, err, tag.RowsAffected())
		}
	}
}

// The render ports answer as the read API, reader by reader, the matrix's (M8 design 6.3, M8 P2c spec §2.13, R6, R7,
// re-106 m11, m13), on a copy of its prepared database served by the app, the ports wired as the app wires them
// (appRenderer). The work items and their comments for issueColumns' readers, among them one in the intake, one
// archived, one under another's (parityFixture); the cycles and the modules for cycleColumns'; the projects, the
// archived among them, for projectColumns': each rendered visible exactly when the read API answers 200, and then
// alike in each field the two share, but for a reader who sees only his own work items (the guest, and the workspace
// admin who is a guest, of acme's public project): his own work item's parent, Seeded, which he reads as none, and its
// intake's duplicate, Seeded, the same, a delivery gives by its stored id (M8 design 3.2). acme's admin, none of acme's
// private project's members, renders it and none of its work items, cycles or modules (R7's two sides). Then acme's
// three projects are deleted, and each renders gone for each reader exactly when he read it before: by his workspace
// role, his membership at its deletion or its being public (R7); the member ended before the deletion reads none.
func TestWebhookRenderIsTheReadAPIsReaderByReader(t *testing.T) {
	d := prepareMatrix(t)
	s := d.seeded.in(t)
	url := pgtest.NewDatabaseFrom(t, d.url)
	cfg := d.config(t, url, nil)
	p := parityWorld{d: d, s: s, contract: apitest.Load(t), base: startApp(t, cfg, migrations.FS())}
	parityFixture(t, openPool(t, url), s)
	p.render, p.readTx = appRenderer(t, cfg)

	var items, comments []parityResource
	for _, i := range [][2]string{{"acme/public", matrixIssue}, {"acme/public", "Member's"}, {"acme/public", "Guest's"},
		{"acme/public", "Admin guest's"}, {"acme/private", matrixIssue}, {"acme/private", "Before's"}, {"acme/archived", matrixIssue},
		{"gone/project", matrixIssue}} {
		id := s.issue(i[0], i[1])
		items = append(items, parityResource{name: i[0] + " " + i[1], kind: webhookdomain.KindIssue, id: id, path: "/api/v0/issues/" + id.String()})
		comments = append(comments, parityResource{name: i[0] + " " + i[1] + "'s comment", kind: webhookdomain.KindIssueComment,
			id: s.comment(i[0], i[1]), path: commentsOf(id), pick: inPage})
	}
	var cycles, modules, projects []parityResource
	for _, key := range []string{"acme/public", "acme/private", "acme/archived", "gone/project"} {
		cycle, module, project := s.cycle(key, "Sprint"), s.module(key, "Release"), s.project(key)
		cycles = append(cycles, parityResource{name: key + " Sprint", kind: webhookdomain.KindCycle, id: cycle, path: "/api/v0/cycles/" + cycle.String()})
		modules = append(modules, parityResource{name: key + " Release", kind: webhookdomain.KindModule, id: module, path: "/api/v0/modules/" + module.String()})
		projects = append(projects, parityResource{name: key, kind: webhookdomain.KindProject, id: project, path: "/api/v0/projects/" + project.String()})
	}
	mine := [2]uuid.UUID{s.cycle("acme/public", "Mine"), s.module("acme/public", "Mine")}
	cycles = append(cycles, parityResource{name: "acme/public Mine", kind: webhookdomain.KindCycle, id: mine[0], path: "/api/v0/cycles/" + mine[0].String()})
	modules = append(modules, parityResource{name: "acme/public Mine", kind: webhookdomain.KindModule, id: mine[1], path: "/api/v0/modules/" + mine[1].String()})
	// The fields a reader who sees only his own work items reads otherwise, by his account and the resource.
	setApart := map[string][]string{string(callerGuest) + " acme/public Guest's": {"parent_id"},
		string(callerAdminGuest) + " acme/public Admin guest's": {"intake.duplicate_to_id"}}
	for _, table := range []struct {
		name      string
		columns   []caller
		resources []parityResource
	}{{"work items", issueColumns, items}, {"comments", issueColumns, comments}, {"cycles", cycleColumns, cycles},
		{"modules", cycleColumns, modules}, {"projects", projectColumns, projects}} {
		for _, c := range parityReaders(table.columns) {
			t.Run(table.name+"/"+string(accountOf(c)), func(t *testing.T) {
				for _, r := range table.resources {
					p.compare(t, c, r, setApart[string(accountOf(c))+" "+r.name])
				}
			})
		}
	}
	seed := s.issue("acme/public", matrixIssue).String()
	for _, own := range []struct {
		c     caller
		name  string
		field func(map[string]any) any
	}{{callerGuestOwn, "Guest's", func(data map[string]any) any { return data["parent_id"] }},
		{callerAdminGuestOwn, "Admin guest's", func(data map[string]any) any {
			intake, _ := data["intake"].(map[string]any)
			return intake["duplicate_to_id"]
		}}} {
		var data map[string]any
		if err := json.Unmarshal(p.rendered(t, own.c, webhookdomain.KindIssue, s.issue("acme/public", own.name)).JSON, &data); err != nil ||
			own.field(data) != seed {
			t.Errorf("%s's own work item rendered for him: %v, %v; want Seeded by its stored id, %s", own.c, data, err, seed)
		}
	}
	for _, r := range []parityResource{projects[1], items[4], cycles[1], modules[1]} {
		if got, want := p.rendered(t, callerAdminOnly, r.kind, r.id).Seen == shared.RenderVisible, r.kind == webhookdomain.KindProject; got != want {
			t.Errorf("acme's admin, none of its private project's members: %s rendered visible %t; want %t (R7)", r.name, got, want)
		}
	}

	t.Run("deleted projects", func(t *testing.T) {
		keys, readers := []string{"acme/public", "acme/private", "acme/archived"}, parityReaders(projectColumns)
		before := map[string]int{}
		for _, c := range readers {
			for _, key := range keys {
				before[string(accountOf(c))+" "+key], _ = p.read(t, c, "/api/v0/projects/"+s.project(key).String())
			}
		}
		for _, key := range keys {
			if status, answer := call(t, p.contract, http.MethodDelete, p.base+"/api/v0/projects/"+s.project(key).String(),
				d.tokens[callerProjectAdmin], ""); status != http.StatusNoContent {
				t.Fatalf("PA's deletion of %s = %d %s; want 204", key, status, answer)
			}
		}
		seen := func(c caller, key string) shared.RenderSeen {
			return p.rendered(t, c, webhookdomain.KindProject, s.project(key)).Seen
		}
		for _, c := range readers {
			for _, key := range keys {
				want := shared.RenderHidden
				if before[string(accountOf(c))+" "+key] == http.StatusOK {
					want = shared.RenderGone
				}
				if got := seen(c, key); got != want {
					t.Errorf("%s, deleted, rendered for %s: gone %t; want gone exactly when he read it before (%d)", key, accountOf(c),
						got == shared.RenderGone, before[string(accountOf(c))+" "+key])
				}
			}
		}
		for _, cell := range []struct {
			why  string
			c    caller
			key  string
			gone bool
		}{
			{"a member at its deletion", callerProjectMember, "acme/private", true},
			{"the workspace's admin, none of its members", callerAdminOnly, "acme/private", true},
			{"a workspace member, the project public", callerMemberPublic, "acme/public", true},
			{"a member ended before its deletion", callerBefore, "acme/private", false},
		} {
			if got := seen(cell.c, cell.key) == shared.RenderGone; got != cell.gone {
				t.Errorf("%s, deleted, for %s (%s): gone %t; want %t (R7)", cell.key, cell.c, cell.why, got, cell.gone)
			}
		}
	})
}
