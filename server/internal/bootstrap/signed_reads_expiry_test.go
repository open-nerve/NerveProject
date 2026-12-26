package bootstrap

import (
	"encoding/binary"
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"
	"uuid"
)

// viewerMoment is the second of the hour at which the URLs shown to viewer
// expire, by its id: an account's, or that of an invitation whose link is
// opened, which names no account.
func viewerMoment(viewer uuid.UUID) int64 {
	return int64(binary.BigEndian.Uint64(viewer[8:]) % 3600)
}

// The URLs one account is shown expire together, at a moment of the hour of
// its own, whichever operation answers them and whosever images they are of:
// a member's avatar expires as the one who lists him does. So do those that
// an invitation's link shows, each link's at a moment of its own. None is
// answered with less than five minutes left, or more than sixty-five.
func TestTheURLsAViewerIsShownExpireTogether(t *testing.T) {
	t.Parallel()
	w := newIssueWorld(t)
	f := newSignedFiles(t, w, "bob")
	type operation struct {
		name, by, method, path, body string
		status                       int
		viewer                       uuid.UUID
	}
	var operations []operation
	for _, read := range w.signedReads(f, "bob") {
		viewer := w.ids["bob"]
		if read.by == "" {
			viewer = f.link.id
		}
		operations = append(operations, operation{read.name, read.by, http.MethodGet, read.path, "", 200, viewer})
	}
	member := queryIDs(t, w.pool, "SELECT id FROM workspace_members WHERE workspace_id=$1 AND member_id=$2", w.acme, w.ids["bob"])[0]
	cover := uploadedAssetHTTP(t, w, "alice", "PROJECT_COVER", assetScopeBody("new_project", w.acme), "new.png", "image/png", assetTestPNG(t)).Asset.ID
	operations = append(operations,
		operation{"listWorkspaceMembers as another", "alice", "GET", acmePath + "/members", "", 200, w.ids["alice"]},
		operation{"updateMe", "bob", "PATCH", "/api/v0/me", `{}`, 200, w.ids["bob"]},
		operation{"updateWorkspace", "alice", "PATCH", acmePath, `{}`, 200, w.ids["alice"]},
		operation{"updateWorkspaceMember", "alice", "PATCH", "/api/v0/workspace-members/" + member.String(), `{"role":15}`, 200, w.ids["alice"]},
		operation{"acceptWorkspaceInvitation", "olga", "POST", f.invitationPath() + "/accept", fmt.Sprintf(`{"token":%q}`, f.link.token), 200, w.ids["olga"]},
		operation{"createProject", "alice", "POST", acmePath + "/projects", fmt.Sprintf(`{"name":"Site","identifier":"SITE","cover_image_asset_id":%q}`, cover), 201, w.ids["alice"]},
		operation{"updateProject", "alice", "PATCH", w.webPath(), `{}`, 200, w.ids["alice"]},
		operation{"archiveProject", "alice", "POST", w.webPath() + "/archive", "", 200, w.ids["alice"]},
		operation{"unarchiveProject", "alice", "POST", w.webPath() + "/unarchive", "", 200, w.ids["alice"]},
		operation{"joinProject", "wanda", "POST", w.webPath() + "/join", "", 200, w.ids["wanda"]},
	)
	for _, op := range operations {
		t.Run(op.name, func(t *testing.T) {
			sent := time.Now()
			body := w.send(t, op.by, op.method, op.path, op.body, op.status)
			answered := time.Now()
			var value any
			decodeAnswer(t, body, &value)
			signed := 0
			eachString(value, "", func(field, text string) {
				if !strings.HasSuffix(field, "expires_at") {
					return
				}
				signed++
				at, err := time.Parse(time.RFC3339Nano, text)
				if err != nil {
					t.Fatal(err)
				}
				if at.Unix()%3600 != viewerMoment(op.viewer) || at.Nanosecond() != 0 {
					t.Errorf("%s = %s, want second %d of an hour", field, text, viewerMoment(op.viewer))
				}
				if at.Before(sent.Add(5*time.Minute)) || at.After(answered.Add(65*time.Minute)) {
					t.Errorf("%s = %s, answered at %s; want 5 to 65 minutes later", field, text, answered.UTC())
				}
			})
			if signed == 0 {
				t.Errorf("signed nothing: %s", body)
			}
		})
	}
}
