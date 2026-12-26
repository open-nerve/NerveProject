package bootstrap

import (
	"errors"
	"log/slog"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/open-nerve/NerveProject/server/internal/platform/config"
	"github.com/open-nerve/NerveProject/server/internal/platform/outbound"
)

// K9 at a webhook's creation and change (M8 design 2, 3.5; M8 P2b spec
// §2.11, R3, R8, R16), through the wired app of testConfig, whose
// webhook.allow_cidrs is 127.0.0.1/32: http://127.0.0.1:9/h is created;
// and an address of this host the allow list is not exactly, a private
// one, the unspecified one, a link-local one, a cloud's metadata or host
// address, each embedded in IPv6 too, and a URL whose syntax the rules
// refuse, another scheme, credentials or a zone, are each refused as
// webhook.url_not_allowed, created and changed to, and nothing is
// written: no row, and the webhook's URL as it was. IP literals alone,
// which no resolver answers (spec R16): a host name's ways, a candidate
// among others refused, a resolver's failure, its time out or no answer,
// are the outbound package's tests' (admit_test.go), with an injected
// resolver, and webhook_ports_test.go's, the use cases' and the HTTP
// adapter's, each its part.
func TestAWebhooksAddressIsCheckedWhenItIsCreatedAndChanged(t *testing.T) {
	t.Parallel()
	w := newIssueWorld(t)
	kept := w.newHook(t, "alice", "acme", `{"url":"http://127.0.0.1:9/h"}`)
	for _, url := range []string{
		"http://127.0.0.2/", "http://10.0.0.1/", "http://192.168.1.1/", "http://[::1]/", "http://[fe80::1]/", "http://0.0.0.0/",
		"http://169.254.169.254/", "http://100.100.100.200/", "http://168.63.129.16/", "http://[fd00:ec2::254]/",
		"http://[::ffff:10.0.0.1]/", "http://[64:ff9b::a83f:8110]/", "ftp://x/", "http://user:secret@127.0.0.1:9/h",
		"http://[fe80::1%25en0]/",
	} {
		t.Run(url, func(t *testing.T) {
			before, was := hooksIn(t, w.pool, w.acme), storedHook(t, w.pool, kept.ID).URL
			for _, write := range []struct{ method, path string }{{http.MethodPost, hooksOf("acme")}, {http.MethodPatch, hookPath(kept.ID)}} {
				status, answer := call(t, w.contract, write.method, w.base+write.path, w.tokens["alice"], hookBody(url))
				if status != http.StatusUnprocessableEntity || refusalOf(t, []byte(answer), false) != "webhook.url_not_allowed" {
					t.Errorf("%s %s = %d %s; want 422 webhook.url_not_allowed", write.method, write.path, status, answer)
				}
			}
			if n, row := hooksIn(t, w.pool, w.acme), storedHook(t, w.pool, kept.ID); n != before || row.URL != was {
				t.Errorf("after the refusals acme has %d rows, the webhook's URL %s; want %d, %s", n, row.URL, before, was)
			}
		})
	}
}

// webhook.allow_cidrs is the webhook instance's own allow list (M8 design
// 3.5, 15 F; M8 P2b spec §2.11, R8, R9, re-105 m6), the app's other
// configurations: 10.77.0.0/16 admits http://10.77.1.2/ and refuses
// http://10.78.0.1/, while the link preview's client of the same
// configuration refuses 10.77.1.2 still; 127.0.0.0/8 admits no address of
// this host, not even 127.0.0.1, which only its exact /32 would; and
// 168.63.0.0/16, which the fixed deny table overlaps, stops the app's
// construction, the error naming the key and the prefix, its pool closed.
// A value that is no prefix, given to newWebhookOutbound directly, is an
// error naming the key.
func TestWebhookAllowCIDRsAreTheWebhookInstancesOwn(t *testing.T) {
	t.Parallel()
	t.Run("10.77.0.0/16", func(t *testing.T) {
		allow := func(c *config.Config) { c.Webhook.AllowCIDRs = []string{"10.77.0.0/16"} }
		w := newIssueWorldWith(t, allow)
		h := w.newHook(t, "alice", "acme", `{"url":"http://10.77.1.2/"}`)
		for _, write := range []struct{ method, path string }{{http.MethodPost, hooksOf("acme")}, {http.MethodPatch, hookPath(h.ID)}} {
			if status, answer := call(t, w.contract, write.method, w.base+write.path, w.tokens["alice"], `{"url":"http://10.78.0.1/"}`); status !=
				http.StatusUnprocessableEntity || refusalOf(t, []byte(answer), false) != "webhook.url_not_allowed" {
				t.Errorf("%s %s to 10.78.0.1 = %d %s; want 422 webhook.url_not_allowed", write.method, write.path, status, answer)
			}
		}
		cfg := testConfig(t, unreachableDB, false)
		allow(&cfg)
		preview, err := newOutbound(cfg, "test")
		if err != nil {
			t.Fatal(err)
		}
		limits := outbound.Limits{ConnectTimeout: time.Second, Timeout: 2 * time.Second, MaxBytes: 1024}
		if _, err := preview.Get(t.Context(), "http://10.77.1.2/", limits); !errors.Is(err, outbound.ErrBlocked) {
			t.Errorf("the link preview's GET of 10.77.1.2 = %v; want ErrBlocked, before any dial", err)
		}
	})
	t.Run("127.0.0.0/8", func(t *testing.T) {
		w := newIssueWorldWith(t, func(c *config.Config) { c.Webhook.AllowCIDRs = []string{"127.0.0.0/8"} })
		if status, answer := call(t, w.contract, http.MethodPost, w.base+hooksOf("acme"), w.tokens["alice"], `{"url":"http://127.0.0.1/"}`); status !=
			http.StatusUnprocessableEntity || refusalOf(t, []byte(answer), false) != "webhook.url_not_allowed" {
			t.Errorf("creating a webhook of 127.0.0.1 = %d %s; want 422 webhook.url_not_allowed", status, answer)
		}
	})
	t.Run("168.63.0.0/16", func(t *testing.T) {
		var logs lockedBuffer
		cfg := testConfig(t, unreachableDB, false)
		cfg.Webhook.AllowCIDRs = []string{"168.63.0.0/16"}
		a, err := newApp(t.Context(), cfg, slog.New(slog.NewTextHandler(&logs, nil)), sampleMigrations, testWebUI)
		if a != nil {
			defer a.close()
		}
		if a != nil || err == nil || !strings.Contains(err.Error(), "webhook.allow_cidrs") || !strings.Contains(err.Error(), "168.63.0.0/16") {
			t.Fatalf("newApp = %v, %v; want an error naming webhook.allow_cidrs and 168.63.0.0/16", a, err)
		}
		if !strings.Contains(logs.String(), "database pool created") || !strings.Contains(logs.String(), "database pool closed") {
			t.Errorf("the failure did not close its pool: %s", logs.String())
		}
	})
	t.Run("10.0.0.1/33", func(t *testing.T) {
		cfg := testConfig(t, unreachableDB, false)
		cfg.Webhook.AllowCIDRs = []string{"10.0.0.1/33"}
		if client, err := newWebhookOutbound(cfg, "test"); client != nil || err == nil || !strings.Contains(err.Error(), "webhook.allow_cidrs") {
			t.Errorf("newWebhookOutbound = %v, %v; want an error naming webhook.allow_cidrs", client, err)
		}
	})
}
