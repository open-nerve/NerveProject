package app_test

import (
	"context"
	"errors"
	"fmt"
	"reflect"
	"slices"
	"testing"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/project/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/project/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

var errRenderRead = errors.New("connection reset")

// renderPorts are every port of a project's webhook render at once: the row it decides on; the Authorizer's answer
// and grant, by action; and the project the full read answers. It records each call, with its arguments, in order,
// and fails the one named in fail.
type renderPorts struct {
	row     *app.WebhookRow
	answers map[shared.Action]error
	grants  map[shared.Action]shared.Grant
	project *domain.Project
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

func (p *renderPorts) WebhookProjectRow(_ context.Context, id, reader uuid.UUID) (app.WebhookRow, bool, error) {
	if err := p.call("WebhookProjectRow", id, reader); err != nil || p.row == nil {
		return app.WebhookRow{}, false, err
	}
	return *p.row, true, nil
}

func (p *renderPorts) Authorize(_ context.Context, actor shared.Actor, action shared.Action, t shared.Target) (shared.Grant, error) {
	if err := p.call("Authorize", actor.UserID, action, t.WorkspaceID, t.ProjectID, t.CreatorID); err != nil {
		return shared.Grant{}, err
	}
	return p.grants[action], p.answers[action]
}

func (p *renderPorts) GetProject(_ context.Context, id, userID uuid.UUID) (domain.Project, bool, error) {
	if err := p.call("GetProject", id, userID); err != nil || p.project == nil {
		return domain.Project{}, false, err
	}
	return *p.project, true, nil
}

func (p *renderPorts) render() *app.WebhookRender {
	return app.NewWebhookRender(app.WebhookRenderDeps{Rows: p, Projects: p, Auth: p})
}

var (
	renderAcme, renderWeb = uuid.NewV7(), uuid.NewV7()
	renderOwner           = uuid.NewV7()
)

// An undeleted project's render decides as getProject does (M8 P2c spec 2.9): project.read for the reader alone, on
// its workspace and project; one he does not see, and a role outside the three (Forbidden), are hidden; one he sees is
// read as getProject reads it for him, archived or not. One not there, purged too, is hidden, without a decision.
func TestAWebhookRenderOfAProjectDecidesAsTheReadAPI(t *testing.T) {
	live := app.WebhookRow{WorkspaceID: renderAcme}
	stored := domain.Project{ID: renderWeb, WorkspaceID: renderAcme, Name: "Web"}
	for _, c := range []struct {
		name   string
		row    *app.WebhookRow
		answer error
		want   app.RenderedProject
	}{
		{name: "visible", row: &live, want: app.RenderedProject{Seen: shared.RenderVisible, Project: stored}},
		{name: "not visible", row: &live, answer: shared.ErrNotVisible},
		{name: "forbidden", row: &live, answer: shared.Forbidden()},
		{name: "not there, purged too"},
	} {
		t.Run(c.name, func(t *testing.T) {
			p := &renderPorts{row: c.row, answers: map[shared.Action]error{domain.ActionRead: c.answer}, project: &stored}
			got, err := p.render().Project(context.Background(), renderOwner, renderWeb)
			if err != nil || !reflect.DeepEqual(got, c.want) {
				t.Fatalf("Project = %+v, %v; want %+v", got, err, c.want)
			}
			want := []string{renderLine("WebhookProjectRow", renderWeb, renderOwner)}
			if c.row != nil {
				want = append(want, renderLine("Authorize", renderOwner, domain.ActionRead, renderAcme, renderWeb, uuid.UUID{}))
			}
			if c.want.Seen == shared.RenderVisible {
				want = append(want, renderLine("GetProject", renderWeb, renderOwner))
			}
			if !slices.Equal(p.calls, want) {
				t.Errorf("calls = %q; want %q", p.calls, want)
			}
		})
	}
}

// A deleted project — whichever event (M8 P2c spec R8) — is gone for a reader who read it before its deletion, as
// access's sees decides (M8 P2c spec R7): with his workspace role now, which project.list answers for every active
// member of the workspace, his membership at the deletion and whether it was public. Each of the three items lets
// him through alone: the workspace's admin, an active member at the deletion, and a workspace member or admin of a
// public project; a guest of the workspace sees no public project he is no member of, a member ended before the
// deletion is none at it, and one who is no active member of the workspace now reads nothing. It is never read in
// full, and project.read is not asked: the project is deleted.
func TestADeletedProjectIsGoneForWhoReadItBeforeItsDeletion(t *testing.T) {
	for _, c := range []struct {
		name           string
		role           shared.Role
		answer         error
		public, member bool
		want           shared.RenderSeen
	}{
		{name: "the workspace's admin, private, no member", role: shared.RoleAdmin, want: shared.RenderGone},
		{name: "a member at the deletion, private", role: shared.RoleMember, member: true, want: shared.RenderGone},
		{name: "a guest member at the deletion, private", role: shared.RoleGuest, member: true, want: shared.RenderGone},
		{name: "a workspace member, public, no member", role: shared.RoleMember, public: true, want: shared.RenderGone},
		{name: "a workspace guest, public, no member", role: shared.RoleGuest, public: true, want: shared.RenderHidden},
		{name: "a workspace member, private, ended before the deletion", role: shared.RoleMember, want: shared.RenderHidden},
		{name: "no active member of the workspace", answer: shared.ErrNotVisible, public: true, member: true, want: shared.RenderHidden},
		{name: "a role outside the three", role: shared.Role(10), answer: shared.Forbidden(), public: true, want: shared.RenderHidden},
	} {
		t.Run(c.name, func(t *testing.T) {
			row := app.WebhookRow{WorkspaceID: renderAcme, Public: c.public, Deleted: true, MemberAtDeletion: c.member}
			p := &renderPorts{row: &row, answers: map[shared.Action]error{domain.ActionList: c.answer},
				grants: map[shared.Action]shared.Grant{domain.ActionList: {WorkspaceRole: c.role}}, project: &domain.Project{ID: renderWeb}}
			got, err := p.render().Project(context.Background(), renderOwner, renderWeb)
			if want := (app.RenderedProject{Seen: c.want}); err != nil || !reflect.DeepEqual(got, want) {
				t.Fatalf("Project = %+v, %v; want %+v", got, err, want)
			}
			want := []string{renderLine("WebhookProjectRow", renderWeb, renderOwner),
				renderLine("Authorize", renderOwner, domain.ActionList, renderAcme, uuid.UUID{}, uuid.UUID{})}
			if !slices.Equal(p.calls, want) {
				t.Errorf("calls = %q; want %q", p.calls, want)
			}
		})
	}
}

// A failing read or decision is the render's error, which the delivery retries, never an answer; and so is a project
// that the full read does not find after the row read it undeleted, which one read-only snapshot never shows (M8 P2c
// spec R6, re-106 m6). With the error goes whether he had been judged to read it by then: only of such a delivery is
// he told that it failed (M8 design 3.7).
func TestAWebhookRenderOfAProjectFailsRatherThanGuess(t *testing.T) {
	for _, c := range []struct {
		name, fail                 string
		deleted, missing, unjudged bool
	}{
		{name: "row", fail: "WebhookProjectRow", unjudged: true},
		{name: "decision", fail: "Authorize", unjudged: true},
		{name: "full read", fail: "GetProject"},
		{name: "gone between the reads", missing: true},
		{name: "deleted's decision", fail: "Authorize", deleted: true, unjudged: true},
	} {
		t.Run(c.name, func(t *testing.T) {
			p := &renderPorts{row: &app.WebhookRow{WorkspaceID: renderAcme, Deleted: c.deleted, MemberAtDeletion: true}, fail: c.fail,
				grants: map[shared.Action]shared.Grant{domain.ActionList: {WorkspaceRole: shared.RoleAdmin}}}
			if !c.missing {
				p.project = &domain.Project{ID: renderWeb}
			}
			got, err := p.render().Project(context.Background(), renderOwner, renderWeb)
			if err == nil || (got.Seen == shared.RenderHidden) != c.unjudged {
				t.Fatalf("Project = %+v, %v; want an error, hidden %t", got, err, c.unjudged)
			}
		})
	}
}
