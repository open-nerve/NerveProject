package bootstrap

import (
	"context"
	"fmt"
	"net"
	"net/http"
	"time"

	"github.com/open-nerve/NerveProject/server/internal/platform/config"
)

// healthcheckTimeout bounds the one request of `nerve healthcheck` (M8 P7a
// spec §2.5).
const healthcheckTimeout = 3 * time.Second

// Healthcheck implements `nerve healthcheck`, the image's health probe: one
// GET of /readyz from the server cfg describes, on this host; nil only for a
// 200. It builds nothing else: no pool, module, HTTP server, rate limiter,
// job or outbound client (M8 P7a spec §2.5, R8; archtest's Healthcheck row).
func Healthcheck(ctx context.Context, cfg config.Config) error {
	addr, err := localAddr(cfg.Server.Addr)
	if err != nil {
		return err
	}
	if err := readyCheck(ctx, addr, healthcheckTimeout); err != nil {
		return fmt.Errorf("not ready: %w", err)
	}
	return nil
}

// localAddr is where this host reaches a server listening on listen: an
// unspecified host (empty or 0.0.0.0, or ::) becomes the loopback address of
// its family; any other host is kept.
func localAddr(listen string) (string, error) {
	host, port, err := net.SplitHostPort(listen)
	if err != nil {
		return "", fmt.Errorf("server.addr: %w", err)
	}
	switch host {
	case "", "0.0.0.0":
		host = "127.0.0.1"
	case "::":
		host = "::1"
	}
	return net.JoinHostPort(host, port), nil
}

// readyCheck sends one GET to http://addr/readyz with healthClient(timeout):
// only a 200 from addr itself is ready.
func readyCheck(ctx context.Context, addr string, timeout time.Duration) error {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, "http://"+addr+"/readyz", nil)
	if err != nil {
		return err
	}
	resp, err := healthClient(timeout).Do(req)
	if err != nil {
		return err
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("GET %s: %s", req.URL, resp.Status)
	}
	return nil
}

// healthClient sends the health check's one request: it waits for the answer
// at most timeout, reads no proxy from the environment and follows no
// redirect.
func healthClient(timeout time.Duration) *http.Client {
	return &http.Client{
		Timeout:       timeout,
		Transport:     &http.Transport{Proxy: nil, DisableKeepAlives: true},
		CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
	}
}
