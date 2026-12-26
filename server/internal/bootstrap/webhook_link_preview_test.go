package bootstrap

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"slices"
	"sync/atomic"
	"testing"

	"github.com/open-nerve/NerveProject/server/internal/platform/config"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// crawledLink is the metadata the crawl of link stored, once it ran
// (waitUniqueLinkCrawl), and as stored.
func crawledLink(t *testing.T, w issueWorld, link answeredLink) (shared.LinkMetadata, string) {
	t.Helper()
	waitUniqueLinkCrawl(t, w, link)
	var stored []byte
	if err := w.pool.QueryRow(pgtest.Soon(t), "SELECT metadata FROM issue_links WHERE id = $1", link.ID).Scan(&stored); err != nil {
		t.Fatal(err)
	}
	var metadata shared.LinkMetadata
	if err := json.Unmarshal(stored, &metadata); err != nil {
		t.Fatal(err)
	}
	return metadata, string(stored)
}

// crawlBlocked tells whether metadata is a crawl the address policy refused:
// {"error": "blocked", "url": the link's}, no page fetched.
func crawlBlocked(metadata shared.LinkMetadata, link answeredLink) bool {
	return len(metadata) == 2 && metadata["error"] != nil && *metadata["error"] == "blocked" && metadata["url"] != nil &&
		*metadata["url"] == link.URL
}

// The link preview never gets the webhook instance's allow list, as the
// app wires it (M8 design 3.5; M8 P2b spec §2.11, re-105 I5): a link bob,
// Web's member, adds is crawled through the link preview's client alone.
//   - testConfig's: its webhook.allow_cidrs, 127.0.0.1/32, stands for a
//     local range configured for webhooks, its outbound.allow_cidrs is
//     empty; a link to a local httptest server is crawled as blocked, and
//     the server is asked nothing.
//   - webhook.allow_cidrs 10.77.0.0/16: a link to http://10.77.1.2/ is
//     crawled as blocked, not as failed, which it would be were the
//     address admitted and its dial to fail.
func TestTheLinkPreviewNeverGetsTheWebhookAllowList(t *testing.T) {
	t.Parallel()
	if cfg := testConfig(t, unreachableDB, false); !slices.Equal(cfg.Webhook.AllowCIDRs, []string{"127.0.0.1/32"}) || len(cfg.Outbound.AllowCIDRs) != 0 {
		t.Fatalf("testConfig allows webhooks %v and the link preview %v; this test reads 127.0.0.1/32 and none", cfg.Webhook.AllowCIDRs,
			cfg.Outbound.AllowCIDRs)
	}
	t.Run("a local address the webhook allow list has", func(t *testing.T) {
		var asked atomic.Int32
		fixture := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
			asked.Add(1)
			w.Header().Set("Content-Type", "text/html")
			_, _ = w.Write([]byte("<title>Reached</title>"))
		}))
		defer fixture.Close()
		w := newIssueWorld(t)
		link := createLink(t, w, "bob", w.newWorkItem(t), fixture.URL+"/page")
		if metadata, stored := crawledLink(t, w, link); !crawlBlocked(metadata, link) {
			t.Errorf("the crawl of %s stored %s; want it blocked", link.URL, stored)
		}
		if n := asked.Load(); n != 0 {
			t.Errorf("the local server was asked %d times; want none", n)
		}
	})
	t.Run("an address beyond this host the webhook allow list has", func(t *testing.T) {
		w := newIssueWorldWith(t, func(c *config.Config) { c.Webhook.AllowCIDRs = []string{"10.77.0.0/16"} })
		link := createLink(t, w, "bob", w.newWorkItem(t), "http://10.77.1.2/page")
		if metadata, stored := crawledLink(t, w, link); !crawlBlocked(metadata, link) {
			t.Errorf("the crawl of %s stored %s; want it blocked", link.URL, stored)
		}
	})
}
