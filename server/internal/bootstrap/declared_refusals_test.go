package bootstrap

import (
	"fmt"
	"net/http"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/asset/domain"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
)

// The refusals the contract declares of an operation that no story of
// another test comes to, each answered by the app itself
// (TestEveryDeclaredCodeIsAnsweredByTheApp).

// declaredRefusal is a request of the account by, and the code it is refused
// with.
type declaredRefusal struct {
	name, by, method, path, body string
	status                       int
	code                         string
}

func (w issueWorld) refuse(t *testing.T, refusals ...declaredRefusal) {
	t.Helper()
	for _, r := range refusals {
		t.Run(r.name, func(t *testing.T) {
			before := fileAssetRows(t, w)
			w.refusesAs(t, r.by, r.method, r.path, r.body, r.status, r.code)
			if after := fileAssetRows(t, w); after != before {
				t.Errorf("the refusal changed the files from %s to %s", before, after)
			}
		})
	}
}

func TestNamesInUseAreRefused(t *testing.T) {
	t.Parallel()
	w := newIssueWorld(t)
	ops := "/api/v0/projects/" + createdProject(t, w.contract, w.base, w.tokens["alice"], "acme", "Ops", "OPS").String()
	w.refuse(t,
		declaredRefusal{"an account's address", "", http.MethodPost, "/api/v0/auth/register", `{"email":"Alice@example.com","password":"Tr0ub4dor&3"}`, 409, "identity.email_taken"},
		declaredRefusal{"a workspace's slug", "olga", http.MethodPost, "/api/v0/workspaces", `{"name":"Acme too","slug":"acme"}`, 409, "workspace.slug_taken"},
		declaredRefusal{"another project's identifier", "alice", http.MethodPatch, ops, `{"identifier":"web"}`, 409, "project.identifier_taken"},
		declaredRefusal{"another project's name", "alice", http.MethodPatch, ops, `{"name":"Web"}`, 409, "project.name_taken"},
	)
}

// A declined invitation is still there, and takes no other answer and no
// other role; one is not found by a token that is not its own.
func TestAnAnsweredInvitationTakesNoOther(t *testing.T) {
	t.Parallel()
	w := newIssueWorld(t)
	declined := invite(t, w.contract, w.base, w.tokens["alice"], "acme", "olga@example.com")
	path := "/api/v0/workspace-invitations/" + declined.id.String()
	token := fmt.Sprintf(`{"token":%q}`, declined.token)
	other := invite(t, w.contract, w.base, w.tokens["alice"], "acme", "newcomer@example.com")
	w.refuse(t, declaredRefusal{"declining by another's token", "olga", http.MethodPost, path + "/decline", fmt.Sprintf(`{"token":%q}`, other.token), 404, "workspace.invitation_not_found"})
	answerInvitation(t, w.contract, w.base, w.tokens["olga"], "decline", declined, http.StatusNoContent)
	w.refuse(t,
		declaredRefusal{"declining again", "olga", http.MethodPost, path + "/decline", token, 409, "workspace.invitation_responded"},
		declaredRefusal{"accepting after all", "olga", http.MethodPost, path + "/accept", token, 409, "workspace.invitation_responded"},
		declaredRefusal{"another role", "alice", http.MethodPatch, path, `{"role":5}`, 409, "workspace.invitation_responded"},
	)
}

// A draft outlives its writer's sight of the project he wrote it for.
func TestADraftIsNotPublishedToAProjectOutOfSight(t *testing.T) {
	t.Parallel()
	w := newIssueWorld(t)
	d := createDraftHTTP(t, w, "bob", fmt.Sprintf(`{"project_id":%q,"payload":{"name":"Left behind"}}`, w.web))
	w.send(t, "alice", http.MethodPatch, "/api/v0/projects/"+w.web.String(), `{"network":0}`, 200)
	w.send(t, "alice", http.MethodDelete, bobsMembership(t, w), "", 204)
	w.refuse(t, declaredRefusal{"publishing", "bob", http.MethodPost, publishPath(d.ID), "", 404, "project.not_found"})
}

// fileWorld is a world with files to refuse.
type fileWorld struct {
	issueWorld
	image []byte
}

func (w fileWorld) uploaded(t *testing.T, by, purpose, scope string) uuid.UUID {
	t.Helper()
	return uploadedAssetHTTP(t, w.issueWorld, by, purpose, scope, "a.png", "image/png", w.image).Asset.ID
}

// stored is a file whose bytes are uploaded and not confirmed yet.
func (w fileWorld) stored(t *testing.T, by, purpose, scope string) uuid.UUID {
	t.Helper()
	file := prepareAssetHTTP(t, w.issueWorld, by, purpose, scope, "a.png", "image/png", len(w.image))
	putAssetHTTP(t, w.issueWorld, file, w.image, 204)
	return file.Asset.ID
}

func (w fileWorld) exec(t *testing.T, sql string, args ...any) {
	t.Helper()
	if _, err := w.pool.Exec(pgtest.Soon(t), sql, args...); err != nil {
		t.Fatal(err)
	}
}

const userScope = `{"kind":"user"}`

func assetPath(id uuid.UUID) string { return "/api/v0/assets/" + id.String() }

func copyBody(purpose, scope string) string {
	return fmt.Sprintf(`{"purpose":%q,"scope":%s}`, purpose, scope)
}

func TestAHostRefusesAFileItMayNotShow(t *testing.T) {
	t.Parallel()
	w := fileWorld{newIssueWorld(t), assetTestPNG(t)}
	w.intakeOn(t)
	item, submitted := w.newWorkItem(t), w.submit(t, "bob", `{"name":"Submitted"}`).ID
	comment := w.newComment(t, "bob", item)
	project, workspace := "/api/v0/projects/"+w.web.String(), "/api/v0/workspaces/acme"
	created := func(cover uuid.UUID) string {
		return fmt.Sprintf(`{"name":"Covered","identifier":"COVERED","cover_image_asset_id":%q}`, cover)
	}
	field := func(name string, id uuid.UUID) string { return fmt.Sprintf(`{%q:%q}`, name, id) }
	html := func(name string, id uuid.UUID) string { return fmt.Sprintf(`{%q:%q}`, name, issueImageHTML(id)) }

	t.Run("not uploaded", func(t *testing.T) {
		pending := func(by, purpose, scope string) uuid.UUID {
			return prepareAssetHTTP(t, w.issueWorld, by, purpose, scope, "a.png", "image/png", len(w.image)).Asset.ID
		}
		w.refuse(t,
			declaredRefusal{"a new project's cover", "alice", http.MethodPost, workspace + "/projects",
				created(pending("alice", "PROJECT_COVER", assetScopeBody("new_project", w.acme))), 409, "asset.not_uploaded"},
			declaredRefusal{"a project's cover", "alice", http.MethodPatch, project,
				field("cover_image_asset_id", pending("alice", "PROJECT_COVER", assetScopeBody("project", w.web))), 409, "asset.not_uploaded"},
			declaredRefusal{"a workspace's logo", "alice", http.MethodPatch, workspace,
				field("logo_asset_id", pending("alice", "WORKSPACE_LOGO", assetScopeBody("workspace", w.acme))), 409, "asset.not_uploaded"},
			declaredRefusal{"a submission's image", "bob", http.MethodPatch, intakeItemPath(submitted),
				html("description_html", pending("bob", "ISSUE_DESCRIPTION", assetScopeBody("issue", submitted))), 409, "asset.not_uploaded"},
			declaredRefusal{"a comment's image", "bob", http.MethodPatch, commentPath(comment.ID),
				html("comment_html", pending("bob", "COMMENT_DESCRIPTION", assetScopeBody("comment", comment.ID))), 409, "asset.not_uploaded"},
		)
	})
	t.Run("not there", func(t *testing.T) {
		w.refuse(t,
			declaredRefusal{"a new submission's image", "bob", http.MethodPost, intakePath(w.web),
				fmt.Sprintf(`{"name":"With an image","description_html":%q}`, issueImageHTML(uuid.NewV7())), 404, "asset.not_found"},
			declaredRefusal{"a submission's image", "bob", http.MethodPatch, intakeItemPath(submitted), html("description_html", uuid.NewV7()), 404, "asset.not_found"},
			declaredRefusal{"a comment's image", "bob", http.MethodPatch, commentPath(comment.ID), html("comment_html", uuid.NewV7()), 404, "asset.not_found"},
		)
	})
	// A host that takes a file lets go of the one before under the same
	// locks, so that no request leaves a file bound and shown nowhere: the
	// rows are written so.
	t.Run("bound", func(t *testing.T) {
		bound := func(by, purpose, scope string) uuid.UUID {
			id := w.uploaded(t, by, purpose, scope)
			w.exec(t, "UPDATE file_assets SET bound_at = now() WHERE id = $1", id)
			return id
		}
		w.refuse(t,
			declaredRefusal{"an avatar", "alice", http.MethodPatch, "/api/v0/me", field("avatar_asset_id", bound("alice", "USER_AVATAR", userScope)), 409, "asset.bound"},
			declaredRefusal{"a workspace's logo", "alice", http.MethodPatch, workspace,
				field("logo_asset_id", bound("alice", "WORKSPACE_LOGO", assetScopeBody("workspace", w.acme))), 409, "asset.bound"},
			declaredRefusal{"a new project's cover", "alice", http.MethodPost, workspace + "/projects",
				created(bound("alice", "PROJECT_COVER", assetScopeBody("new_project", w.acme))), 409, "asset.bound"},
			declaredRefusal{"a project's cover", "alice", http.MethodPatch, project,
				field("cover_image_asset_id", bound("alice", "PROJECT_COVER", assetScopeBody("project", w.web))), 409, "asset.bound"},
			declaredRefusal{"a new comment's attachment", "bob", http.MethodPost, commentsOf(item),
				fmt.Sprintf(`{"comment_html":"<p>Again</p>","attachment_ids":[%q]}`, bound("bob", "COMMENT_ATTACHMENT", assetScopeBody("new_comment", item))), 409, "asset.bound"},
		)
	})
	// The image a host shows is of another kind than it takes: again no
	// request's doing.
	t.Run("the one it shows is another's", func(t *testing.T) {
		avatar, cover := w.uploaded(t, "alice", "USER_AVATAR", userScope), w.uploaded(t, "alice", "USER_COVER", userScope)
		w.exec(t, "UPDATE users SET avatar_asset_id = $2 WHERE id = $1", w.ids["alice"], cover)
		w.exec(t, "UPDATE workspaces SET logo_asset_id = $2 WHERE id = $1", w.acme, cover)
		w.exec(t, "UPDATE projects SET cover_image_asset_id = $2 WHERE id = $1", w.web, cover)
		w.refuse(t,
			declaredRefusal{"an avatar", "alice", http.MethodPatch, "/api/v0/me", field("avatar_asset_id", avatar), 409, "asset.scope_changed"},
			declaredRefusal{"a workspace's logo", "alice", http.MethodPatch, workspace,
				field("logo_asset_id", w.uploaded(t, "alice", "WORKSPACE_LOGO", assetScopeBody("workspace", w.acme))), 409, "asset.scope_changed"},
			declaredRefusal{"a project's cover", "alice", http.MethodPatch, project,
				field("cover_image_asset_id", w.uploaded(t, "alice", "PROJECT_COVER", assetScopeBody("project", w.web))), 409, "asset.scope_changed"},
		)
	})
}

func TestAFileIsRefusedForWhatItsHostHasBecome(t *testing.T) {
	t.Parallel()
	w := fileWorld{newIssueWorld(t), assetTestPNG(t)}
	other := createdProject(t, w.contract, w.base, w.tokens["alice"], "acme", "Other", "OTHER")
	w.makeMember(t, "bob", other, 15)
	item := w.newWorkItem(t)
	attachment := w.uploaded(t, "bob", "ISSUE_ATTACHMENT", assetScopeBody("issue", item))
	prepare := func(purpose, scope string) string {
		return assetPrepareBody(purpose, scope, "a.png", "image/png", int64(len(w.image)))
	}

	t.Run("a comment of another's", func(t *testing.T) {
		bobs := w.newComment(t, "bob", item)
		mine := w.stored(t, "bob", "COMMENT_ATTACHMENT", assetScopeBody("comment", bobs.ID))
		w.refuse(t, declaredRefusal{"a copy to it", "alice", http.MethodPost, duplicateAssetPath(attachment),
			copyBody("COMMENT_ATTACHMENT", assetScopeBody("comment", bobs.ID)), 403, "issue.not_author"})
		// A comment never changes hands, and only its author prepares a file
		// on it: the row is written so.
		w.exec(t, "UPDATE issue_comments SET actor_id = $2, created_by_id = $2 WHERE id = $1", bobs.ID, w.ids["alice"])
		w.refuse(t, declaredRefusal{"the confirmation of a file on it", "bob", http.MethodPost, completeAssetPath(mine), `{}`, 403, "issue.not_author"})
	})
	t.Run("an intake turned off", func(t *testing.T) {
		w.intakeOn(t)
		submitted := w.submit(t, "bob", `{"name":"Submitted"}`).ID
		w.send(t, "alice", http.MethodPatch, "/api/v0/projects/"+w.web.String(), `{"intake_view":false}`, 200)
		w.refuse(t, declaredRefusal{"a copy to its item", "bob", http.MethodPost, duplicateAssetPath(attachment),
			copyBody("ISSUE_ATTACHMENT", assetScopeBody("issue", submitted)), 409, "issue.intake_disabled"})
	})
	t.Run("a draft moved", func(t *testing.T) {
		d := createDraftHTTP(t, w.issueWorld, "bob", fmt.Sprintf(`{"project_id":%q,"payload":{"name":"Moves"}}`, w.web))
		scope := assetScopeBody("draft", d.ID)
		file := w.uploaded(t, "bob", "DRAFT_ISSUE_ATTACHMENT", scope)
		// A preparation that has seen the draft's project and waits for its
		// lock finds the draft in another.
		holder, err := w.pool.Begin(t.Context())
		if err != nil {
			t.Fatal(err)
		}
		defer func() { _ = holder.Rollback(t.Context()) }()
		if _, err := holder.Exec(t.Context(), "SELECT 1 FROM projects WHERE id = $1 FOR UPDATE", w.web); err != nil {
			t.Fatal(err)
		}
		before := fileAssetRows(t, w.issueWorld)
		req := newRequest(t, http.MethodPost, w.base+"/api/v0/assets", w.tokens["bob"], []byte(prepare("DRAFT_ISSUE_ATTACHMENT", scope)))
		response := sendInBackground(req)
		pgtest.WaitForStatementLockWaitOn(t, w.pool, "projects", 5*time.Second, "LockProjects")
		if _, err := holder.Exec(t.Context(), "UPDATE draft_issues SET project_id = $2 WHERE id = $1", d.ID, other); err != nil {
			t.Fatal(err)
		}
		if err := holder.Commit(t.Context()); err != nil {
			t.Fatal(err)
		}
		got := receiveWithin(t, response, 5*time.Second, "the preparation that waited")
		if got.err != nil {
			t.Fatal(got.err)
		}
		w.contract.CheckResponse(t, req, got.res)
		if after := fileAssetRows(t, w.issueWorld); got.res.StatusCode != 409 || problemCode(t, got.body) != "asset.scope_changed" || after != before {
			t.Errorf("the preparation that waited = %d %s, the files %s; want 409 asset.scope_changed, the files %s", got.res.StatusCode, got.body, after, before)
		}
		// The draft moved and not its file, which a move takes along.
		w.refuse(t,
			declaredRefusal{"its file", "bob", http.MethodGet, assetPath(file), "", 409, "asset.scope_changed"},
			declaredRefusal{"its file's content", "bob", http.MethodGet, assetPath(file) + "/content", "", 409, "asset.scope_changed"},
			declaredRefusal{"its file's deletion", "bob", http.MethodDelete, assetPath(file), "", 409, "asset.scope_changed"},
		)
	})
	t.Run("a project archived", func(t *testing.T) {
		w.send(t, "alice", http.MethodPost, "/api/v0/projects/"+w.web.String()+"/archive", "", 200)
		scope := assetScopeBody("issue", item)
		w.refuse(t,
			declaredRefusal{"a new file", "bob", http.MethodPost, "/api/v0/assets", prepare("ISSUE_ATTACHMENT", scope), 409, "project.archived"},
			declaredRefusal{"a copy", "bob", http.MethodPost, duplicateAssetPath(attachment), copyBody("ISSUE_ATTACHMENT", scope), 409, "project.archived"},
			declaredRefusal{"a deletion", "bob", http.MethodDelete, assetPath(attachment), "", 409, "project.archived"},
		)
	})
}

// A file prepared or published while it was allowed is refused once it no
// longer is. A smaller limit comes with a start of the app, a shorter list of
// image types with a version: the rows are written as a file of before has
// them.
func TestAFileIsRefusedForWhatItIs(t *testing.T) {
	t.Parallel()
	plain, store := newAssetCompleteWorld(t, func(*assetComponents) {})
	w := fileWorld{plain, assetTestPNG(t)}
	const past = 5<<20 + 1 // testConfig's limit and one
	resize := func(id uuid.UUID) uuid.UUID {
		w.exec(t, "UPDATE file_assets SET size = $2 WHERE id = $1", id, past)
		return id
	}
	unsupported, gone := w.stored(t, "bob", "USER_AVATAR", userScope), w.uploaded(t, "bob", "USER_AVATAR", userScope)
	w.exec(t, `UPDATE file_assets SET attributes = attributes || '{"content_type":"image/bmp"}' WHERE id = $1`, unsupported)
	if err := store.Delete(t.Context(), finalKey(t, w.issueWorld, gone)); err != nil {
		t.Fatal(err)
	}
	w.refuse(t,
		declaredRefusal{"confirming one too large", "bob", http.MethodPost, completeAssetPath(resize(w.stored(t, "bob", "USER_AVATAR", userScope))), `{}`, 413, "asset.too_large"},
		declaredRefusal{"copying one too large", "bob", http.MethodPost, duplicateAssetPath(resize(w.uploaded(t, "bob", "USER_AVATAR", userScope))),
			copyBody("USER_AVATAR", userScope), 413, "asset.too_large"},
	)
	for _, r := range []declaredRefusal{
		{"confirming a type images may not have", "bob", http.MethodPost, completeAssetPath(unsupported), `{}`, 415, "asset.type_unsupported"},
		{"copying one whose object is gone", "bob", http.MethodPost, duplicateAssetPath(gone), copyBody("USER_AVATAR", userScope), 409, "asset.object_missing"},
	} {
		t.Run(r.name, func(t *testing.T) { w.refusesAs(t, r.by, r.method, r.path, r.body, r.status, r.code) }) // each leaves the attempt's candidate in a row
	}
}

func finalKey(t *testing.T, w issueWorld, id uuid.UUID) domain.ObjectKey {
	t.Helper()
	var key string
	if err := w.pool.QueryRow(pgtest.Soon(t), "SELECT storage_metadata->'final'->>'key' FROM file_assets WHERE id = $1", id).Scan(&key); err != nil {
		t.Fatal(err)
	}
	return domain.ObjectKey(key)
}
