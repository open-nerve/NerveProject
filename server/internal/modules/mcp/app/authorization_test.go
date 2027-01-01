package app

import (
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/mcp/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

func TestAuthorizationAtPort(t *testing.T) {
	user, p, q, ws := uuid.New(), uuid.New(), uuid.New(), uuid.New()
	a := shared.Actor{UserID: user, SessionID: uuid.New()}
	now := time.Now()
	ctx := shared.WithActor(t.Context(), a)
	const issuer = "https://nerve.test"
	b := domain.Binding{User: user, Client: "public", Grant: uuid.New(), Version: 1, Connection: uuid.New(), Workspace: ws, Issuer: issuer, Resource: issuer + "/api/mcp"}
	k := domain.Choices{"R.issue": true, "R.issue:issue": true}
	ps := []domain.Limit{{Project: p, Epoch: 1, Keys: k, OwnOnly: true}}
	d := domain.Delegation{Binding: b, ClientKeys: k, Epoch: 1, Projects: ps, Expires: now.Add(time.Minute)}
	live := domain.Current{Binding: b, Epoch: 1, Projects: ps, Active: true}
	if _, err := (Authorization{}).Target(ctx, p, "R.issue", now); err == nil {
		t.Error("open default")
	}
	s := Authorization{Delegation: d, Current: live}
	if _, err := s.Target(t.Context(), p, "R.issue", now); err == nil {
		t.Error("anonymous")
	}
	if _, err := s.Target(shared.WithActor(ctx, shared.Actor{UserID: uuid.New()}), p, "R.issue", now); err == nil {
		t.Error("other user")
	}
	if _, err := s.Target(ctx, q, "R.issue", now); err == nil {
		t.Error("unselected project")
	}
	scope, err := s.Target(ctx, p, "R.issue", now)
	if err != nil || !scope.OwnOnly || scope.ProjectID != p || scope.WorkspaceID != ws {
		t.Fatal(scope, err)
	}
	grants, err := s.ProjectReads(ctx, []shared.ProjectGrant{{ProjectID: q}, {ProjectID: p}}, "R.issue", now)
	if err != nil || len(grants) != 1 || !grants[0].OwnOnly || grants[0].ProjectID != p {
		t.Fatal(grants, err)
	}
}

func TestSameOriginKey(t *testing.T) {
	const base = "https://nerve.test"
	for _, tc := range []struct{ input, want string }{
		{"I-1", "I-1"}, {base + "/acme/browse/I-1", "I-1"}, {base + "/acme/browse/%C4%B0-1", "İ-1"},
		{base + "/beta/browse/I-1", ""}, {"https://user@nerve.test/acme/browse/I-1", ""},
		{"https://nerve.test.evil/acme/browse/I-1", ""}, {base + "/acme/browse/I-1%2Fother", ""}, {base + "/acme/browse/I-1?t=blocked", ""},
	} {
		got := IssueKey(base, "acme", tc.input)
		if got != tc.want {
			t.Errorf("%s: %q", tc.input, got)
		}
	}
}

func TestPortScopeBindsSubjectAndIntent(t *testing.T) {
	ctx := t.Context()
	u := shared.Actor{UserID: uuid.New()}
	p := uuid.New()
	b := domain.Binding{User: u.UserID, Workspace: uuid.New(), Connection: uuid.New(), Grant: uuid.New(), Version: 1, Resource: "https://nerve.test/api/mcp", Issuer: "https://nerve.test", Client: "demo"}
	k := domain.Choices{"R.issue": true, "R.issue:issue": true, "W.update": true, "W.update:issue": true, "W.update:changes": true, "W.update:changes.priority": true}
	ls := []domain.Limit{{Project: p, Keys: k, Epoch: 1}}
	now := time.Now()
	auth := Authorization{
		Delegation: domain.Delegation{Binding: b, ClientKeys: k, Epoch: 1, Projects: ls, Expires: now.Add(time.Minute)},
		Current:    domain.Current{Binding: b, Epoch: 1, Projects: ls, Active: true},
	}
	ctx = shared.WithActor(ctx, u)
	r, err := auth.Target(ctx, p, "R.issue", now)
	if err != nil || !r.CanRead(ctx) || r.CanPatch(ctx, WorkPatch{}) || r.CanComment(ctx) {
		t.Fatal("read can write")
	}
	other := shared.WithActor(ctx, shared.Actor{UserID: uuid.New()})
	if r.CanRead(other) {
		t.Fatal("wrong actor")
	}
	r.ProjectID = uuid.New()
	if r.CanRead(ctx) {
		t.Fatal("substitution")
	}
	patch, err := auth.Target(ctx, p, "W.update", now)
	val := "high"
	if err != nil || !patch.CanPatch(ctx, WorkPatch{Priority: &val}) || patch.CanPatch(ctx, WorkPatch{Priority: &val, SetTargetDate: true}) {
		t.Fatal("patch field bypass")
	}
}

func TestAuthorizedBeforeCountingAndPaging(t *testing.T) {
	now := time.Now()
	p, q := uuid.New(), uuid.New()
	b := domain.Binding{User: uuid.New(), Workspace: uuid.New(), Grant: uuid.New(), Version: 1, Client: "client", Connection: uuid.New(), Issuer: "https://example.test", Resource: "https://example.test/api/mcp"}
	ctx := shared.WithActor(t.Context(), shared.Actor{UserID: b.User})
	keys := domain.Choices{"R.search": true}
	ps := []domain.Limit{{Project: p, Epoch: 1, Keys: keys, OwnOnly: true}, {Project: q, Epoch: 1, Keys: keys}}
	s := Authorization{Delegation: domain.Delegation{Binding: b, Epoch: 1, Projects: ps[:1], ClientKeys: keys, Expires: now.Add(time.Minute)},
		Current: domain.Current{Binding: b, Epoch: 1, Active: true, Projects: ps}}
	type row struct {
		project uuid.UUID
		own     bool
		key     string
	}
	rows := []row{{q, true, "I-1"}, {q, true, "I-2"}, {p, false, "İ-2"}, {p, true, "İ-1"}}
	readPage := func(grants []shared.ProjectGrant) (int, string) {
		n, first := 0, ""
		for _, r := range rows {
			for _, g := range grants {
				if g.ProjectID == r.project && (!g.OwnOnly || r.own) {
					n++
					if n == 1 {
						first = r.key
					}
				}
			}
		}
		return n, first
	}
	native := []shared.ProjectGrant{{ProjectID: q}, {ProjectID: p}}
	if n, first := readPage(native); n != 4 || first != "I-1" {
		t.Fatal("invalid negative control")
	}
	for _, visible := range [][]shared.ProjectGrant{native, native[1:]} {
		grants, err := s.ProjectReads(ctx, visible, "R.search", now)
		if err != nil {
			t.Fatal(err)
		}
		if n, first := readPage(grants); n != 1 || first != "İ-1" {
			t.Fatal("scope affected page", n, first)
		}
	}
}
