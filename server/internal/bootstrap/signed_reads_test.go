package bootstrap

import (
	"bytes"
	"fmt"
	"image"
	"image/png"
	"net/http"
	"net/url"
	"strings"
	"testing"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/platform/config"
)

// signedFiles are the files whose URLs the signed reads answer: an avatar,
// acme's logo, Web's cover and a file attached to a work item of Web's; and
// an invitation of olga to acme, whose link shows the logo too.
type signedFiles struct {
	avatar, logo, cover, attachment uuid.UUID
	item                            uuid.UUID
	link                            invitationLink
}

const acmePath = "/api/v0/workspaces/acme"

func (w issueWorld) webPath() string { return "/api/v0/projects/" + w.web.String() }

// newSignedFiles uploads the files and puts each where it shows, the avatar
// on the account who. The images are assetTestPNG.
func newSignedFiles(t *testing.T, w issueWorld, who string) signedFiles {
	t.Helper()
	f := signedFiles{
		avatar: bindRaceImage(t, w, who, "USER_AVATAR", `{"kind":"user"}`, "/api/v0/me", "avatar"),
		logo:   bindRaceImage(t, w, "alice", "WORKSPACE_LOGO", assetScopeBody("workspace", w.acme), acmePath, "logo"),
		cover:  bindRaceImage(t, w, "alice", "PROJECT_COVER", assetScopeBody("project", w.web), w.webPath(), "cover_image"),
		item:   w.newWorkItem(t),
		link:   invite(t, w.contract, w.base, w.tokens["alice"], "acme", "olga@example.com"),
	}
	f.attachment = uploadedAssetHTTP(t, w, "alice", "ISSUE_ATTACHMENT", assetScopeBody("issue", f.item), "a.png", "image/png", assetTestPNG(t)).Asset.ID
	return f
}

func (f signedFiles) invitationPath() string {
	return "/api/v0/workspace-invitations/" + f.link.id.String()
}

// signedRead is a read whose answer carries signed URLs, sent as the account
// by, or without a token.
type signedRead struct{ name, by, path string }

// signedReads is every such read, each showing one of f's files, sent as by.
func (w issueWorld) signedReads(f signedFiles, by string) []signedRead {
	return []signedRead{
		{"getMe", by, "/api/v0/me"},
		{"listWorkspaces", by, "/api/v0/workspaces"},
		{"getWorkspace", by, acmePath},
		{"listWorkspaceMembers", by, acmePath + "/members"},
		{"listProjects", by, acmePath + "/projects"},
		{"getProject", by, w.webPath()},
		{"resolveAssetContent", by, "/api/v0/assets/" + f.attachment.String() + "/content"},
		{"getWorkspaceInvitation", "", f.invitationPath() + "?token=" + url.QueryEscape(f.link.token)},
	}
}

// aroundCommit is read's answer from a snapshot taken before a change was
// committed and from one taken after.
type aroundCommit struct {
	signedRead
	earlier, later answer
}

// around sends each of reads twice, stops one right after its snapshot was
// taken and the other before, has commit commit its change while they are
// stopped, which must not wait for them, and lets them go on.
func (w issueWorld) around(t *testing.T, reads []signedRead, commit func()) []aroundCommit {
	t.Helper()
	type stopped struct{ earlier, later func() answer }
	stops := make([]stopped, len(reads))
	for i, read := range reads {
		request := func() *http.Request { return newRequest(t, http.MethodGet, w.base+read.path, w.tokens[read.by], nil) }
		stops[i] = stopped{earlier: w.stopAtSnapshot(t, request(), true), later: w.stopAtSnapshot(t, request(), false)}
	}
	commit()
	out := make([]aroundCommit, len(reads))
	for i, read := range reads {
		out[i] = aroundCommit{signedRead: read, earlier: stops[i].earlier(), later: stops[i].later()}
	}
	return out
}

// newSignedWorld is newObservedIssueWorld with connections enough for every
// signed read to hold one twice.
func newSignedWorld(t *testing.T) issueWorld {
	t.Helper()
	return newObservedIssueWorldWith(t, func(cfg *config.Config) { cfg.Database.MaxConns = 24 })
}

// eachString calls visit with every string of value, an answer decoded, and
// the field it is of.
func eachString(value any, field string, visit func(field, text string)) {
	switch v := value.(type) {
	case map[string]any:
		for name, value := range v {
			eachString(value, name, visit)
		}
	case []any:
		for _, value := range v {
			eachString(value, field, visit)
		}
	case string:
		visit(field, v)
	}
}

// signedContents is what each signed URL in body answers.
func signedContents(t *testing.T, w issueWorld, body []byte) [][]byte {
	t.Helper()
	var value any
	decodeAnswer(t, string(body), &value)
	var out [][]byte
	eachString(value, "", func(_, text string) {
		if !strings.HasPrefix(text, "/static/local/") {
			return
		}
		res, content := send(t, newRequest(t, http.MethodGet, w.base+text, "", nil))
		if res.StatusCode != http.StatusOK {
			t.Errorf("GET %s = %d, want the file", text, res.StatusCode)
		}
		out = append(out, content)
	})
	return out
}

// shows fails the test unless got is 200 and every signed URL in it, one at
// least, answers content.
func (r aroundCommit) shows(t *testing.T, w issueWorld, got answer, content []byte) {
	t.Helper()
	if got.res.StatusCode != http.StatusOK {
		t.Errorf("%s = %d %s, want 200", r.name, got.res.StatusCode, got.body)
		return
	}
	files := signedContents(t, w, got.body)
	if len(files) == 0 {
		t.Errorf("%s signed nothing: %s", r.name, got.body)
	}
	for _, file := range files {
		if !bytes.Equal(file, content) {
			t.Errorf("%s signed another file than its snapshot's: %s", r.name, got.body)
		}
	}
}

// A read that signs answers as of one read-only snapshot, the check of its
// credential included. A change committed before the snapshot was taken is
// seen: the read is refused, or its list no longer shows what the change
// ended, and nothing of it is signed. One committed later is not: the read
// answers what it saw, signed, and those URLs live out their time, as those
// signed a moment earlier do.
func TestASignedReadIsOneSnapshot(t *testing.T) {
	t.Parallel()
	// every is the reads of a caller, each answered with status.
	every := func(status int) map[string]int {
		return map[string]int{"getMe": status, "listWorkspaces": status, "getWorkspace": status, "listWorkspaceMembers": status,
			"listProjects": status, "getProject": status, "resolveAssetContent": status}
	}
	ofAcme := map[string]int{"listWorkspaces": 200, "getWorkspace": 404, "listWorkspaceMembers": 404, "listProjects": 404, "getProject": 404, "resolveAssetContent": 404}
	ofWeb := map[string]int{"listProjects": 200, "getProject": 404, "resolveAssetContent": 404}
	ofTheFile := map[string]int{"resolveAssetContent": 404}
	ofTheLink := map[string]int{"getWorkspaceInvitation": 404}
	for _, tt := range []struct {
		name string
		// change is whose reads, and the change that ends them.
		change func(t *testing.T, w issueWorld, f signedFiles) (by string, commit func())
		// ends is each read the change ends, and its status from then on.
		ends map[string]int
	}{
		{"the session logged out", func(t *testing.T, w issueWorld, _ signedFiles) (string, func()) {
			var session authTokens
			decodeAnswer(t, w.send(t, "", "POST", "/api/v0/auth/login", `{"email":"bob@example.com","password":"Tr0ub4dor&3"}`, 200), &session)
			w.tokens["bob's session"] = session.AccessToken
			return "bob's session", func() {
				w.send(t, "", "POST", "/api/v0/auth/logout", fmt.Sprintf(`{"refresh_token":%q}`, session.RefreshToken), 204)
			}
		}, every(401)},
		{"the token revoked", func(t *testing.T, w issueWorld, _ signedFiles) (string, func()) {
			token := createPAT(t, w.contract, w.base, w.tokens["bob"])
			w.tokens["bob's token"] = token.Token
			return "bob's token", func() { w.send(t, "bob", "DELETE", "/api/v0/api-tokens/"+token.ID, "", 204) }
		}, every(401)},
		{"the account deactivated", func(t *testing.T, w issueWorld, _ signedFiles) (string, func()) {
			return "bob", func() { w.send(t, "bob", "POST", "/api/v0/me/deactivate", "", 204) }
		}, every(401)},
		{"removed from the workspace", func(t *testing.T, w issueWorld, _ signedFiles) (string, func()) {
			member := queryIDs(t, w.pool, "SELECT id FROM workspace_members WHERE workspace_id=$1 AND member_id=$2", w.acme, w.ids["bob"])[0]
			return "bob", func() { w.send(t, "alice", "DELETE", "/api/v0/workspace-members/"+member.String(), "", 204) }
		}, ofAcme},
		{"the workspace deleted", func(t *testing.T, w issueWorld, _ signedFiles) (string, func()) {
			return "bob", func() { w.send(t, "alice", "DELETE", acmePath, "", 204) }
		}, ofAcme},
		{"the project made private", func(t *testing.T, w issueWorld, _ signedFiles) (string, func()) {
			return "walt", func() { w.send(t, "alice", "PATCH", w.webPath(), `{"network":0}`, 200) }
		}, map[string]int{"listProjects": 200, "getProject": 404}}, // walt, none of Web's members, reads none of its files
		{"removed from the private project", func(t *testing.T, w issueWorld, _ signedFiles) (string, func()) {
			w.send(t, "alice", "PATCH", w.webPath(), `{"network":0}`, 200)
			member := queryIDs(t, w.pool, "SELECT id FROM project_members WHERE project_id=$1 AND member_id=$2", w.web, w.ids["bob"])[0]
			return "bob", func() { w.send(t, "alice", "DELETE", "/api/v0/project-members/"+member.String(), "", 204) }
		}, ofWeb},
		{"the project deleted", func(t *testing.T, w issueWorld, _ signedFiles) (string, func()) {
			return "bob", func() { w.send(t, "alice", "DELETE", w.webPath(), "", 204) }
		}, ofWeb},
		{"the work item deleted", func(t *testing.T, w issueWorld, f signedFiles) (string, func()) {
			return "bob", func() { w.send(t, "alice", "DELETE", "/api/v0/issues/"+f.item.String(), "", 204) }
		}, ofTheFile},
		{"the file deleted", func(t *testing.T, w issueWorld, f signedFiles) (string, func()) {
			return "bob", func() { w.send(t, "alice", "DELETE", "/api/v0/assets/"+f.attachment.String(), "", 204) }
		}, ofTheFile},
		{"the invitation withdrawn", func(t *testing.T, w issueWorld, f signedFiles) (string, func()) {
			return "", func() { w.send(t, "alice", "DELETE", f.invitationPath(), "", 204) }
		}, ofTheLink},
		{"the invitation accepted", func(t *testing.T, w issueWorld, f signedFiles) (string, func()) {
			return "", func() { answerInvitation(t, w.contract, w.base, w.tokens["olga"], "accept", f.link, 200) }
		}, ofTheLink},
		{"the invited account deactivated", func(t *testing.T, w issueWorld, _ signedFiles) (string, func()) {
			return "", func() { w.send(t, "olga", "POST", "/api/v0/me/deactivate", "", 204) }
		}, ofTheLink},
	} {
		t.Run(tt.name, func(t *testing.T) {
			w := newSignedWorld(t)
			f := newSignedFiles(t, w, "bob")
			by, commit := tt.change(t, w, f)
			var reads []signedRead
			for _, read := range w.signedReads(f, by) {
				if _, ended := tt.ends[read.name]; ended {
					reads = append(reads, read)
				}
			}
			if len(reads) != len(tt.ends) {
				t.Fatalf("reads %v, want those of %v", reads, tt.ends)
			}
			gone := map[string]string{"listWorkspaces": w.acme.String(), "listProjects": w.web.String()}
			for _, r := range w.around(t, reads, commit) {
				r.shows(t, w, r.earlier, assetTestPNG(t))
				want, ended := tt.ends[r.name], gone[r.name]
				if got := r.later; got.res.StatusCode != want || want == 200 && bytes.Contains(got.body, []byte(ended)) {
					t.Errorf("%s from a snapshot after the change = %d %s; want %d without %q", r.name, got.res.StatusCode, got.body, want, ended)
				}
			}
		})
	}
}

// The image a read names and the file it signs are of one snapshot too: a
// read whose snapshot was taken before the images were replaced shows the
// old ones, one after it the new ones, and neither leaves an image out.
func TestASignedReadShowsTheImagesOfItsSnapshot(t *testing.T) {
	t.Parallel()
	w := newSignedWorld(t)
	f := newSignedFiles(t, w, "bob")
	var drawn bytes.Buffer
	if err := png.Encode(&drawn, image.NewGray(image.Rect(0, 0, 5, 4))); err != nil {
		t.Fatal(err)
	}
	next := func(who, purpose, scope string) string {
		return uploadedAssetHTTP(t, w, who, purpose, scope, "next.png", "image/png", drawn.Bytes()).Asset.ID.String()
	}
	avatar := next("bob", "USER_AVATAR", `{"kind":"user"}`)
	logo := next("alice", "WORKSPACE_LOGO", assetScopeBody("workspace", w.acme))
	cover := next("alice", "PROJECT_COVER", assetScopeBody("project", w.web))
	var reads []signedRead
	for _, read := range w.signedReads(f, "bob") {
		if read.name != "resolveAssetContent" { // it names no image: its path is the file
			reads = append(reads, read)
		}
	}
	for _, r := range w.around(t, reads, func() {
		w.send(t, "bob", "PATCH", "/api/v0/me", fmt.Sprintf(`{"avatar_asset_id":%q}`, avatar), 200)
		w.send(t, "alice", "PATCH", acmePath, fmt.Sprintf(`{"logo_asset_id":%q}`, logo), 200)
		w.send(t, "alice", "PATCH", w.webPath(), fmt.Sprintf(`{"cover_image_asset_id":%q}`, cover), 200)
	}) {
		r.shows(t, w, r.earlier, assetTestPNG(t))
		r.shows(t, w, r.later, drawn.Bytes())
	}
}
