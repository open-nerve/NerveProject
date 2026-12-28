package app

import (
	"context"
	"errors"
	"fmt"
	"reflect"
	"slices"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/planning/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

var errRenderRead = errors.New("connection reset")

// renderPorts are every port of a webhook render at once: the rows it decides on, by id; the Authorizer's answer; the
// cycle, the module and the project's facts the full reads answer; and the clock. It records each call, with its
// arguments, in order, and fails the one named in fail.
type renderPorts struct {
	rows    map[uuid.UUID]WebhookRow
	authErr error
	cycle   *domain.Cycle
	module  *domain.Module
	facts   *ProjectFacts
	now     time.Time
	fail    string
	calls   []string
}

// renderLine is a recorded call: its name and its arguments, each after a space.
func renderLine(name string, args ...any) string {
	for _, a := range args {
		name += fmt.Sprint(" ", a)
	}
	return name
}

func (p *renderPorts) call(name string, args ...any) error {
	p.calls = append(p.calls, renderLine(name, args...))
	if name == p.fail {
		return errRenderRead
	}
	return nil
}

func (p *renderPorts) row(name string, id uuid.UUID) (WebhookRow, bool, error) {
	if err := p.call(name, id); err != nil {
		return WebhookRow{}, false, err
	}
	r, found := p.rows[id]
	return r, found, nil
}

func (p *renderPorts) WebhookCycleRow(_ context.Context, id uuid.UUID) (WebhookRow, bool, error) {
	return p.row("WebhookCycleRow", id)
}

func (p *renderPorts) WebhookModuleRow(_ context.Context, id uuid.UUID) (WebhookRow, bool, error) {
	return p.row("WebhookModuleRow", id)
}

func (p *renderPorts) Authorize(_ context.Context, actor shared.Actor, action shared.Action, t shared.Target) (shared.Grant, error) {
	if err := p.call("Authorize", actor.UserID, action, t.WorkspaceID, t.ProjectID, t.CreatorID); err != nil {
		return shared.Grant{}, err
	}
	return shared.Grant{WorkspaceRole: shared.RoleMember, ProjectRole: shared.RoleGuest, OwnOnly: true}, p.authErr
}

func (p *renderPorts) GetCycle(_ context.Context, id uuid.UUID) (domain.Cycle, bool, error) {
	if err := p.call("GetCycle", id); err != nil || p.cycle == nil {
		return domain.Cycle{}, false, err
	}
	return *p.cycle, true, nil
}

func (p *renderPorts) GetModule(_ context.Context, id uuid.UUID) (domain.Module, bool, error) {
	if err := p.call("GetModule", id); err != nil || p.module == nil {
		return domain.Module{}, false, err
	}
	return *p.module, true, nil
}

func (p *renderPorts) Facts(_ context.Context, id uuid.UUID) (ProjectFacts, bool, error) {
	if err := p.call("Facts", id); err != nil || p.facts == nil {
		return ProjectFacts{}, false, err
	}
	return *p.facts, true, nil
}

func (p *renderPorts) Now() time.Time { return p.now }

func (p *renderPorts) render() *WebhookRender {
	return NewWebhookRender(WebhookRenderDeps{Rows: p, Objects: p, Facts: p, Auth: p, Clock: p})
}

var (
	renderAcme, renderWeb    = uuid.NewV7(), uuid.NewV7()
	renderOwner, renderOther = uuid.NewV7(), uuid.NewV7()
	renderCycle, renderMod   = uuid.NewV7(), uuid.NewV7()
)

// renderRow is a row of the project renderWeb created by renderOther, or by none known for creator false.
func renderRow(creator, deleted bool) WebhookRow {
	r := WebhookRow{WorkspaceID: renderAcme, ProjectID: renderWeb, Deleted: deleted}
	if creator {
		r.CreatedByID = &renderOther
	}
	return r
}

// The decision of a cycle's and a module's render is the read API's (M8 P2c spec 2.9, M8 design 3.6's table):
// cycle.read or module.read for the reader alone, on the row's workspace and project, with its creator; a project he
// does not see — deleted too, which the Authorizer answers so — and a role the rule refuses (the workspace's admin
// who is not the project's member) are hidden, deleted or not; a grant of only his own work items refuses neither
// read. A deleted row he would read is gone, with its project; a row not there, purged too, is hidden, without a
// decision. Nothing is read in full but the visible one.
func TestAWebhookRenderOfACycleOrAModuleDecidesAsTheReadAPI(t *testing.T) {
	cases := []struct {
		name    string
		row     *WebhookRow
		authErr error
		want    shared.RenderSeen
	}{
		{name: "visible, own only", row: new(renderRow(true, false)), want: shared.RenderVisible},
		{name: "visible, creator not known", row: new(renderRow(false, false)), want: shared.RenderVisible},
		{name: "project not visible, or deleted", row: new(renderRow(true, false)), authErr: shared.ErrNotVisible, want: shared.RenderHidden},
		{name: "forbidden: an admin who is no member", row: new(renderRow(true, false)), authErr: shared.Forbidden(), want: shared.RenderHidden},
		{name: "deleted, readable", row: new(renderRow(true, true)), want: shared.RenderGone},
		{name: "deleted, project not visible", row: new(renderRow(true, true)), authErr: shared.ErrNotVisible, want: shared.RenderHidden},
		{name: "deleted, forbidden", row: new(renderRow(true, true)), authErr: shared.Forbidden(), want: shared.RenderHidden},
		{name: "not there, purged too", want: shared.RenderHidden},
	}
	for _, kind := range []string{"cycle", "module"} {
		for _, c := range cases {
			t.Run(kind+"/"+c.name, func(t *testing.T) {
				p := &renderPorts{rows: map[uuid.UUID]WebhookRow{}, authErr: c.authErr, now: time.Date(2026, 12, 7, 9, 0, 0, 0, time.UTC),
					cycle: &domain.Cycle{ID: renderCycle, ProjectID: renderWeb}, module: &domain.Module{ID: renderMod, ProjectID: renderWeb},
					facts: &ProjectFacts{WorkspaceID: renderAcme, Timezone: "UTC"}}
				id, action, rowCall, read := renderCycle, domain.ActionCycleRead, "WebhookCycleRow", []string{renderLine("GetCycle", renderCycle),
					renderLine("Facts", renderWeb)}
				if kind == "module" {
					id, action, rowCall, read = renderMod, domain.ActionModuleRead, "WebhookModuleRow", []string{renderLine("GetModule", renderMod)}
				}
				if c.row != nil {
					p.rows[id] = *c.row
				}
				var seen shared.RenderSeen
				var project uuid.UUID
				var err error
				if kind == "cycle" {
					var got RenderedCycle
					got, err = p.render().Cycle(context.Background(), renderOwner, id)
					seen, project = got.Seen, got.ProjectID
				} else {
					var got RenderedModule
					got, err = p.render().Module(context.Background(), renderOwner, id)
					seen, project = got.Seen, got.ProjectID
				}
				if err != nil || seen != c.want {
					t.Fatalf("render = %d, %v; want %d", seen, err, c.want)
				}
				want := []string{renderLine(rowCall, id)}
				if c.row != nil {
					creator := uuid.UUID{}
					if c.row.CreatedByID != nil {
						creator = *c.row.CreatedByID
					}
					want = append(want, renderLine("Authorize", renderOwner, action, renderAcme, renderWeb, creator))
				}
				if c.want == shared.RenderVisible {
					want = append(want, read...)
				}
				if !slices.Equal(p.calls, want) {
					t.Errorf("calls = %q; want %q", p.calls, want)
				}
				if wantProject := map[bool]uuid.UUID{true: renderWeb}[c.want == shared.RenderGone]; project != wantProject {
					t.Errorf("project = %s; want %s", project, wantProject)
				}
			})
		}
	}
}

// A visible cycle is answered as getCycle answers it: its status on the clock's day in its project's time zone, not
// the clock's (M6 P1 spec 2.3); a visible module as getModule answers it, with its members.
func TestAVisibleCycleOrModuleIsRenderedAsTheReadAPI(t *testing.T) {
	day := shared.DateOf(time.Date(2026, 12, 8, 0, 0, 0, 0, time.UTC))
	stored := domain.Cycle{ID: renderCycle, ProjectID: renderWeb, Name: "Sprint", Dates: domain.Dates{Start: &day, End: &day}}
	module := domain.Module{ID: renderMod, ProjectID: renderWeb, Name: "Auth", MemberIDs: []uuid.UUID{renderOther}}
	p := &renderPorts{rows: map[uuid.UUID]WebhookRow{renderCycle: renderRow(true, false), renderMod: renderRow(true, false)},
		cycle: &stored, module: &module, facts: &ProjectFacts{WorkspaceID: renderAcme, Timezone: "Asia/Tokyo"},
		now: time.Date(2026, 12, 7, 20, 0, 0, 0, time.UTC)}
	got, err := p.render().Cycle(context.Background(), renderOwner, renderCycle)
	if want := (RenderedCycle{Seen: shared.RenderVisible, Cycle: domain.ReadCycle{Cycle: stored, Status: domain.StatusCurrent}}); err != nil ||
		!reflect.DeepEqual(got, want) {
		t.Errorf("Cycle = %+v, %v; want %+v (the 8th in Tokyo)", got, err, want)
	}
	gotModule, err := p.render().Module(context.Background(), renderOwner, renderMod)
	if want := (RenderedModule{Seen: shared.RenderVisible, Module: module}); err != nil || !reflect.DeepEqual(gotModule, want) {
		t.Errorf("Module = %+v, %v; want %+v", gotModule, err, want)
	}
}

// A failing read or decision is the render's error, which the delivery retries, never an answer; and so is a row,
// or a project's facts, that a full read does not find after the row read it undeleted, which one read-only snapshot
// never shows (M8 P2c spec R6, re-106 m6). With the error goes whether he had been judged to read it by then: only of
// such a delivery is he told that it failed (M8 design 3.7).
func TestAWebhookRenderOfPlanningFailsRatherThanGuess(t *testing.T) {
	for _, c := range []struct {
		name, fail, kind string
		missing          string
		unjudged         bool
	}{
		{name: "cycle's row", fail: "WebhookCycleRow", kind: "cycle", unjudged: true},
		{name: "cycle's decision", fail: "Authorize", kind: "cycle", unjudged: true},
		{name: "cycle in full", fail: "GetCycle", kind: "cycle"},
		{name: "cycle's project", fail: "Facts", kind: "cycle"},
		{name: "cycle gone between the reads", missing: "cycle", kind: "cycle"},
		{name: "project gone between the reads", missing: "facts", kind: "cycle"},
		{name: "module's row", fail: "WebhookModuleRow", kind: "module", unjudged: true},
		{name: "module's decision", fail: "Authorize", kind: "module", unjudged: true},
		{name: "module in full", fail: "GetModule", kind: "module"},
		{name: "module gone between the reads", missing: "module", kind: "module"},
	} {
		t.Run(c.name, func(t *testing.T) {
			p := &renderPorts{rows: map[uuid.UUID]WebhookRow{renderCycle: renderRow(true, false), renderMod: renderRow(true, false)}, fail: c.fail,
				cycle: &domain.Cycle{ID: renderCycle, ProjectID: renderWeb}, module: &domain.Module{ID: renderMod, ProjectID: renderWeb},
				facts: &ProjectFacts{WorkspaceID: renderAcme, Timezone: "UTC"}, now: time.Date(2026, 12, 7, 9, 0, 0, 0, time.UTC)}
			switch c.missing {
			case "cycle":
				p.cycle = nil
			case "module":
				p.module = nil
			case "facts":
				p.facts = nil
			}
			var seen shared.RenderSeen
			var err error
			if c.kind == "cycle" {
				var got RenderedCycle
				got, err = p.render().Cycle(context.Background(), renderOwner, renderCycle)
				seen = got.Seen
			} else {
				var got RenderedModule
				got, err = p.render().Module(context.Background(), renderOwner, renderMod)
				seen = got.Seen
			}
			if err == nil || (seen == shared.RenderHidden) != c.unjudged {
				t.Fatalf("render = %d, %v; want an error, hidden %t", seen, err, c.unjudged)
			}
		})
	}
}
