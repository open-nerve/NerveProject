package bootstrap

import (
	"context"
	"testing"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/mcp"
)

func (w *nativeWorld) reject(t *testing.T, s mcp.NativeStep) {
	t.Helper()
	if _, err := w.port.Inspect(w.ctx, s); err == nil {
		t.Fatal("unexpectedly eligible", s.Right)
	}
}

func (w *nativeWorld) stale(t *testing.T, s mcp.NativeStep) {
	t.Helper()
	hooks := mcp.NativeHooks{Protect: func(context.Context, mcp.NativeImpact) error { return nil },
		Receipt: func(context.Context, mcp.NativeReceipt) error { t.Fatal("attempted stale write"); return nil }}
	if _, err := w.port.Apply(w.ctx, s, hooks); err == nil {
		t.Fatal("accepted drift", s.Right)
	}
}

func TestMCPNativeDiscussion(t *testing.T) {
	t.Parallel()
	w := newNativeWorld(t, "bob")
	id := w.newWorkItemIn(t, w.web, `{"name":"discussion"}`)
	note := w.command("D.add", id)
	note.Text = "ordinary @someone"
	note.Mentions = []uuid.UUID{w.ids["alice"]}
	w.prepare(t, &note)
	edit := w.command("W.update", id)
	edit.Priority = "high"
	w.prepare(t, &edit)
	w.execute(t, edit, false)
	w.execute(t, note, true)
	result := w.execute(t, note, false)
	if result.Resource == uuid.Nil() || result.Events != 1 || result.Subscriptions != 1 || result.Revision == "" {
		t.Fatal("comment insert facts")
	}
	foreign := w.newComment(t, "alice", id)
	change := w.command("D.edit", id)
	change.Resource, change.Text, change.Revision = foreign.ID, "new", result.Revision
	w.reject(t, change)
	change.Resource = result.Resource
	change.Issue = w.newWorkItemIn(t, w.web, `{"name":"other"}`)
	w.reject(t, change)
	change.Issue = id
	w.prepare(t, &change)
	if !w.execute(t, change, false).Changed {
		t.Fatal("edit")
	}
	for _, resource := range []uuid.UUID{uuid.Nil(), result.Resource} {
		add := w.command("D.react", id)
		add.Resource, add.Reaction = resource, "10084"
		w.prepare(t, &add)
		if w.execute(t, add, false).Events != 1 {
			t.Fatal("reaction")
		}
		w.reject(t, add)
		add.Right = "D.unreact"
		w.prepare(t, &add)
		w.execute(t, add, false)
	}
	for _, right := range []string{"D.unsubscribe", "D.subscribe"} {
		step := w.command(right, id)
		w.prepare(t, &step)
		if r := w.execute(t, step, false); r.Events != 0 || r.Subscriptions != 1 || !r.Changed {
			t.Fatal("subscription")
		}
		w.prepare(t, &step)
		if w.execute(t, step, false).Changed {
			t.Fatal("duplicate subscription effect")
		}
	}
	link := w.command("W.link", id)
	link.URL = "file:///etc"
	w.reject(t, link)
	link.URL = "https://example.org/1"
	w.prepare(t, &link)
	result = w.execute(t, link, false)
	link.Right, link.Resource, link.URL = "W.edit_link", result.Resource, "https://example.org/2"
	w.prepare(t, &link)
	w.execute(t, link, false)
	link.Right, link.URL = "W.delete_link", ""
	w.prepare(t, &link)
	w.execute(t, link, false)
}

func TestMCPNativeCommentFiles(t *testing.T) {
	t.Parallel()
	w := newNativeWorld(t, "bob")
	id := w.newWorkItem(t)
	asset := commentAsset(t, w.issueWorld, "bob", "new_comment", id, false)
	var c answeredComment
	decodeAnswer(t, w.send(t, "bob", "POST", commentsOf(id), commentAssetsBody(t, "<p>files</p>", asset.Asset.ID), 201), &c)
	deleteStep := w.command("D.delete", id)
	deleteStep.Resource = c.ID
	impact := w.prepare(t, &deleteStep)
	if len(impact.Files) != 1 || impact.Files[0] != asset.Asset.ID {
		t.Fatal("file effect missing")
	}
	w.execute(t, deleteStep, true)
	if _, err := w.pool.Exec(t.Context(), "UPDATE file_assets SET storage_revision=storage_revision+1 WHERE id=$1", asset.Asset.ID); err != nil {
		t.Fatal(err)
	}
	w.stale(t, deleteStep)
	w.prepare(t, &deleteStep)
	w.execute(t, deleteStep, false)
	var deleted bool
	if err := w.pool.QueryRow(t.Context(), "SELECT deleted_at IS NOT NULL FROM file_assets WHERE id=$1", asset.Asset.ID).Scan(&deleted); err != nil || !deleted {
		t.Fatal("cascade failed", err)
	}
}

func TestMCPNativeStableResources(t *testing.T) {
	t.Parallel()
	w := newNativeWorld(t, "bob")
	id := w.newWorkItem(t)
	comment := w.newComment(t, "bob", id)
	w.send(t, "alice", "POST", relationsOf(id), relating("blocking", w.newWorkItem(t)), 201)
	w.send(t, "bob", "POST", "/api/v0/issues/"+id.String()+"/links", `{"url":"https://example.org"}`, 201)
	a := w.read(t, map[string]any{"issue": "WEB-1", "include": []any{"relations", "comments", "links"}})
	for _, tc := range []struct{ section, key, kind string }{{"relations", "relation_ref", "relation"}, {"links", "link_ref", "link"}, {"comments", "ref", "comment"}} {
		row := detailRows(t, a, tc.section)[0]
		raw, _ := row[tc.key].(string)
		project, resource, ok := w.q.Resolve(tc.kind, raw)
		if !ok || project != w.web || resource == uuid.Nil() {
			t.Errorf("missing %s", tc.kind)
		}
		if tc.kind == "comment" && (resource != comment.ID || row["revision"] == nil) {
			t.Error("missing exact comment revision")
		}
	}
}
