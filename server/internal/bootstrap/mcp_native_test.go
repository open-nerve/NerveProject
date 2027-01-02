package bootstrap

import (
	"context"
	"errors"
	"slices"
	"strings"
	"testing"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/mcp"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

type nativeWorld struct {
	*detailWorld
	ctx  context.Context
	port mcp.NativePort
}

func newNativeWorld(t *testing.T, who string) *nativeWorld {
	t.Helper()
	w := newDetailWorld(t, who)
	ctx := shared.WithActor(t.Context(), shared.Actor{UserID: w.ids[who], GrantID: uuid.NewV7()})
	return &nativeWorld{w, w.q.Scoped(ctx, "R.issue"), w.c.mcpNative()}
}

func (w *nativeWorld) command(right string, id uuid.UUID) mcp.NativeStep {
	return mcp.NativeStep{Workspace: w.acme, Project: w.web, Issue: id, Right: right}
}

func (w *nativeWorld) prepare(t *testing.T, s *mcp.NativeStep) mcp.NativeImpact {
	t.Helper()
	p, err := w.port.Inspect(w.ctx, *s)
	if err != nil || p.Stamp == "" || !slices.Contains(p.Users, w.ids[w.who]) {
		t.Fatal("inspect", s.Right, err)
	}
	s.Expected = p.Stamp
	return p
}

func (w *nativeWorld) execute(t *testing.T, s mcp.NativeStep, fail bool) mcp.NativeReceipt {
	t.Helper()
	var got mcp.NativeReceipt
	var entered, recorded bool
	rejected := errors.New("receipt rejected")
	hooks := mcp.NativeHooks{
		Protect: func(ctx context.Context, p mcp.NativeImpact) error {
			if _, ok := postgres.Tx(ctx); !ok || entered || p.Stamp != s.Expected {
				t.Fatal("bad protected impact")
			}
			entered = true
			return nil
		},
		Receipt: func(ctx context.Context, r mcp.NativeReceipt) error {
			if _, ok := postgres.Tx(ctx); !ok || !entered || recorded {
				t.Fatal("wrong order or transaction")
			}
			got, recorded = r, true
			if fail {
				return rejected
			}
			return nil
		},
	}
	result, err := w.port.Apply(w.ctx, s, hooks)
	if fail {
		if !errors.Is(err, rejected) || !recorded || result.Changed {
			t.Fatal("unreported receipt failure", err)
		}
		return result
	}
	if err != nil || !recorded || result.Issue != got.Issue || result.Changed != got.Changed || result.Project != s.Project {
		t.Fatal("native execution", s.Right, err)
	}
	return result
}

func TestMCPNativeAtomic(t *testing.T) {
	t.Parallel()
	w := newNativeWorld(t, "bob")
	s := w.command("W.create", uuid.Nil())
	s.Title = "Native"
	s.Description = "first paragraph"
	s.Assignees = []uuid.UUID{w.ids["alice"]}
	s.Due = "2030-01-01"
	p := w.prepare(t, &s)
	if !p.DefaultState || p.State == uuid.Nil() || !slices.Equal(p.Assignees, s.Assignees) || p.Due != s.Due {
		t.Fatal("default or schedule absent")
	}
	count := func(want int) {
		var got int
		if err := w.pool.QueryRow(t.Context(), "SELECT count(*) FROM issues WHERE project_id=$1", w.web).Scan(&got); err != nil || got != want {
			t.Fatal("committed count", got, err)
		}
	}
	count(0)
	w.execute(t, s, true)
	count(0)
	r := w.execute(t, s, false)
	count(1)
	if !r.Changed || r.Sequence != 1 || r.Issue == uuid.Nil() || r.Events != 1 || r.Subscriptions != 2 || r.Versions != 1 || r.Revision == "" {
		t.Fatal("missing real creation effects")
	}
	edit := w.command("W.update", r.Issue)
	shift := 2
	edit.DueShiftDays = &shift
	edit.Priority = "high"
	edit.Append = new("new paragraph")
	edit.AssigneesAdd = []uuid.UUID{w.ids["bob"]}
	preview := w.prepare(t, &edit)
	if !preview.Changed || preview.Due != "2030-01-03" {
		t.Fatal("missing due shift")
	}
	w.execute(t, edit, true)
	change := w.execute(t, edit, false)
	if !change.Changed || change.Events != 1 || change.Versions != 1 || change.Subscriptions != 0 {
		t.Fatal("incorrect patch facts")
	}
	if _, err := w.port.Apply(w.ctx, edit, mcp.NativeHooks{Protect: func(context.Context, mcp.NativeImpact) error { return nil }, Receipt: func(context.Context, mcp.NativeReceipt) error { return nil }}); err == nil {
		t.Fatal("blind stale retry")
	}
	no := w.command("W.update", r.Issue)
	no.Priority = "high"
	if w.prepare(t, &no).Changed || w.execute(t, no, false).Changed {
		t.Fatal("unchanged patch reported as mutation")
	}
}

func TestMCPNativeDefaults(t *testing.T) {
	t.Parallel()
	w := newNativeWorld(t, "bob")
	s := w.command("W.create", uuid.Nil())
	s.Title = "Respect effective default"
	w.prepare(t, &s)
	bobDefaultAssignee(t, w.issueWorld)
	w.stale(t, s)
	s.Unassigned = true
	w.reject(t, s)
	s.Unassigned = false
	p := w.prepare(t, &s)
	if !p.DefaultAssignee || !slices.Equal(p.Assignees, []uuid.UUID{w.ids["bob"]}) {
		t.Fatal("missing effective default")
	}
	r := w.execute(t, s, false)
	if r.Subscriptions != 1 {
		t.Fatal("creator and default assignee must share one subscription")
	}
}

func TestMCPNativeContent(t *testing.T) {
	t.Parallel()
	w := newNativeWorld(t, "bob")
	id := w.newWorkItem(t)
	image := uploadedAssetHTTP(t, w.issueWorld, "bob", "ISSUE_DESCRIPTION", attachmentScope("issue", id), "body.png", "image/png", assetTestPNG(t))
	saveIssueImage(t, w.issueWorld, "bob", id, issueImageHTML(image.Asset.ID), 200)
	s := w.command("W.update", id)
	s.Append = new("fresh")
	if len(w.prepare(t, &s).Files) != 0 {
		t.Fatal("preserving a bound image cannot imply file deletion")
	}
	r := w.execute(t, s, false)
	if r.Bindings != 0 || r.Versions != 1 {
		t.Fatal("append should retain the old binding and write a single version")
	}
	var content string
	if err := w.pool.QueryRow(t.Context(), "SELECT description_html FROM issues WHERE id=$1", id).Scan(&content); err != nil || !strings.Contains(content, image.Asset.ID.String()) || !strings.Contains(content, "fresh") {
		t.Fatal("append lost stored image or text", err)
	}
}
