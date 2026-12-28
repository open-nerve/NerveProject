package bootstrap

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"reflect"
	"testing"

	"github.com/open-nerve/NerveProject/server/internal/platform/buildinfo"
	"github.com/open-nerve/NerveProject/server/internal/platform/config"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// The API event must enqueue exactly one job through the production subscriber
// and worker, retaining outbound identity and leaving business audit unchanged.
func TestNewAppCrawlJobRuns(t *testing.T) {
	t.Parallel()
	fixture := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/favicon.ico" {
			w.Header().Set("Content-Type", "image/png")
			_, _ = w.Write([]byte("icon"))
			return
		}
		w.Header().Set("Content-Type", "text/html")
		_, _ = fmt.Fprintf(w, "<title>%s</title>", r.UserAgent())
	}))
	defer fixture.Close()
	w := newIssueWorldWith(t, func(cfg *config.Config) { cfg.Outbound.AllowCIDRs = []string{"127.0.0.1/32"} })
	item := w.newWorkItem(t)
	link := createLink(t, w, "bob", item, fixture.URL+"/page")
	beforeIssue, beforeActivity := issueRow(t, w, item), descriptionRows(t, w, "issue_activities", item)
	var beforeLink string
	if err := w.pool.QueryRow(pgtest.Soon(t), "SELECT (to_jsonb(l)-'metadata')::text FROM issue_links l WHERE id=$1", link.ID).Scan(&beforeLink); err != nil {
		t.Fatal(err)
	}
	waitUniqueLinkCrawl(t, w, link)
	var metadata []byte
	var afterLink string
	if err := w.pool.QueryRow(pgtest.Soon(t), "SELECT metadata,(to_jsonb(l)-'metadata')::text FROM issue_links l WHERE id=$1", link.ID).Scan(&metadata, &afterLink); err != nil {
		t.Fatal(err)
	}
	var got shared.LinkMetadata
	if err := json.Unmarshal(metadata, &got); err != nil {
		t.Fatal(err)
	}
	title, icon, iconURL := "Nerve/"+buildinfo.Get().Version+" (+link preview)", "data:image/png;base64,aWNvbg==", fixture.URL+"/favicon.ico"
	want := shared.LinkMetadata{"title": &title, "url": &link.URL, "favicon": &icon, "favicon_url": &iconURL}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("composed crawl metadata=%s; want %+v", metadata, want)
	}
	if beforeLink != afterLink || beforeIssue != issueRow(t, w, item) || beforeActivity != descriptionRows(t, w, "issue_activities", item) {
		t.Fatal("composed crawl changed link audit, issue or activity")
	}
}
