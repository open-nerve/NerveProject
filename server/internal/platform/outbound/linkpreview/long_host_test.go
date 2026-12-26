package linkpreview_test

import (
	"bytes"
	"encoding/base64"
	"encoding/json"
	"log/slog"
	"math"
	"net"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"

	"github.com/open-nerve/NerveProject/server/internal/platform/outbound/linkpreview"
)

// A page's icon is fetched by the same outbound Get, so an icon whose host
// is longer than 1024 bytes as given is refused before net/http converts
// it with IDNA (M8 P2c spec §2.1; the limited re-review of M8 P2b, outside
// its scope 1): the icon stage is "blocked", no socket is opened, and the
// page's metadata comes back as usual. The host is the loopback literal,
// each of its labels padded with code points IDNA drops (U+00AD, U+200B) and
// kept within the 256 it takes, which net/http converts back to 127.0.0.1
// and dials, so the danger fixture accepting a socket is the sign that the
// conversion ran: at 1024 bytes it does and the icon is fetched; at 1025 it
// never does. No name is resolved and nothing is timed.
func TestAnIconHostLongerThan1024BytesIsBlockedBeforeIDNA(t *testing.T) {
	padding := strings.Repeat("\u00ad", 126)
	for _, tc := range []struct {
		name    string
		last    string // the last label's padding
		bytes   int
		fetched bool
	}{
		{"1024_bytes", strings.Repeat("\u00ad", 128) + "\u200b", 1024, true},
		{"1025_bytes", strings.Repeat("\u00ad", 130), 1025, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			danger, listener, hits := dangerousFixture(t)
			_, port, err := net.SplitHostPort(danger.Listener.Addr().String())
			if err != nil {
				t.Fatal(err)
			}
			host := strings.Join([]string{"127" + padding, "0" + padding, "0" + padding, "1" + tc.last}, ".")
			if len(host) != tc.bytes {
				t.Fatalf("the icon's host is %d bytes, want %d", len(host), tc.bytes)
			}
			icon := &url.URL{Scheme: "http", Host: host + ":" + port, Path: "/icon.png"}
			page := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
				response(w, 200, "text/html; charset=utf-8", `<title>kept</title><link rel="icon" href="`+icon.String()+`">`)
			}))
			defer page.Close()
			var logs bytes.Buffer
			logger := slog.New(slog.NewJSONHandler(&logs, &slog.HandlerOptions{Level: slog.Level(math.MinInt)}))
			got := linkpreview.New(localClient(t), logger).Crawl(t.Context(), page.URL)
			want, sockets := success(page.URL, value("kept")), int32(1)
			if tc.fetched {
				want["favicon"] = value("data:image/png;base64," + base64.StdEncoding.EncodeToString([]byte("danger")))
				want["favicon_url"] = value(icon.String())
				sockets = 2
			}
			wantMetadata(t, got, want)
			if listener.accepted.Load() != sockets || hits.Load() != sockets {
				t.Errorf("a %d-byte icon host: sockets=%d requests=%d, want %d (the control's 1 included)", tc.bytes,
					listener.accepted.Load(), hits.Load(), sockets)
			}
			lines := bytes.Split(bytes.TrimSpace(logs.Bytes()), []byte("\n"))
			if !tc.fetched {
				var entry map[string]any
				if len(lines) != 1 || json.Unmarshal(lines[0], &entry) != nil || entry["stage"] != "icon" || entry["category"] != "blocked" {
					t.Errorf("a %d-byte icon host: want one icon diagnostic of category blocked, got %.200s", tc.bytes, logs.String())
				}
			} else if logs.Len() != 0 {
				t.Errorf("a %d-byte icon host: unexpected diagnostic %.200s", tc.bytes, logs.String())
			}
		})
	}
}
