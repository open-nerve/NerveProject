package bootstrap

import (
	"fmt"
	"testing"

	"github.com/jackc/pgx/v5"

	assetpg "github.com/open-nerve/NerveProject/server/internal/modules/asset/adapter/postgres"
)

// An archive must reject a cover's replacement that reaches the project
// later, and leave its preparation as it was; one that came first is done.
func TestCoverReplacementArchiveRace(t *testing.T) {
	t.Parallel()
	for _, archiveFirst := range []bool{true, false} {
		t.Run(fmt.Sprintf("archive first=%t", archiveFirst), func(t *testing.T) {
			w := newObservedIssueWorld(t)
			projectPath := "/api/v0/projects/" + w.web.String()
			w.send(t, "wanda", "POST", projectPath+"/join", "", 200)
			image := uploadedAssetHTTP(t, w, "wanda", "PROJECT_COVER", assetScopeBody("project", w.web), "next.png", "image/png", assetTestPNG(t)).Asset.ID
			archiveReq := newRequest(t, "POST", w.base+projectPath+"/archive", w.tokens["alice"], nil)
			replaceReq := newRequest(t, "PATCH", w.base+projectPath, w.tokens["wanda"], []byte(fmt.Sprintf(`{"cover_image_asset_id":%q}`, image)))
			archiveProbe, replaceProbe := w.observe(archiveReq), w.observe(replaceReq)
			var barrier pgx.Tx
			var archived, replaced <-chan answer
			if archiveFirst {
				barrier = lockedTables(t, w.pool, "projects", "SHARE")
				defer requestRelease(t, barrier)
				archived = sendInBackground(archiveReq)
				pid := requestBlocked(t, w.pool, archiveProbe, barrier.Conn().PgConn().PID(), "projects")
				replaced = sendInBackground(replaceReq)
				requestBlocked(t, w.pool, replaceProbe, pid, "projects")
			} else {
				barrier = holding(t, w.pool, "SELECT id FROM file_assets WHERE id=$1 FOR SHARE", image)
				defer requestRelease(t, barrier)
				replaced = sendInBackground(replaceReq)
				pid := requestBlocked(t, w.pool, replaceProbe, barrier.Conn().PgConn().PID(), "file_assets")
				archived = sendInBackground(archiveReq)
				requestBlocked(t, w.pool, archiveProbe, pid, "projects")
			}
			requestRelease(t, barrier)
			imageRaceAnswer(t, w, archiveReq, archived, 200)
			want := 200
			if archiveFirst {
				want = 409
			}
			got := imageRaceAnswer(t, w, replaceReq, replaced, want)
			if want == 200 {
				checkImageReply(t, w, string(got.body), "cover_image", image, assetTestPNG(t))
			} else if problemCode(t, got.body) != "project.archived" {
				t.Fatal("archive did not precede image lookup", string(got.body))
			}
			a, err := assetpg.New(w.pool).FindAsset(t.Context(), image)
			if err != nil || (a.BoundAt == nil) != archiveFirst || a.Placement.ProjectID != w.web {
				t.Fatal("archive race consumed refused preparation", a, err)
			}
		})
	}
}
