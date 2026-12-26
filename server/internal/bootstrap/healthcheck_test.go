package bootstrap

import (
	"context"
	"net"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

// nerve healthcheck asks /readyz on this host once and is ready only on a
// 200 from the server itself (M8 P7a spec §2.5, R8).
func TestHealthcheck(t *testing.T) {
	alone(t, timesItself)
	ok := func(http.ResponseWriter, *http.Request) {}
	serve := func(t *testing.T, readyz http.HandlerFunc) string {
		mux := http.NewServeMux()
		mux.HandleFunc("GET /readyz", readyz)
		mux.HandleFunc("GET /ok", ok)
		srv := httptest.NewServer(mux)
		t.Cleanup(srv.Close)
		return srv.Listener.Addr().String()
	}

	t.Run("address on this host", func(t *testing.T) {
		for _, c := range []struct{ listen, want string }{
			{":8080", "127.0.0.1:8080"},
			{"0.0.0.0:8080", "127.0.0.1:8080"},
			{"[::]:8080", "[::1]:8080"},
			{"127.0.0.1:9000", "127.0.0.1:9000"},
			{"localhost:8080", "localhost:8080"},
			{"8080", ""}, // not host:port: an error
		} {
			got, err := localAddr(c.listen)
			if got != c.want || (err != nil) != (c.want == "") {
				t.Errorf("localAddr(%q) = %q, %v; want %q", c.listen, got, err, c.want)
			}
		}
	})
	t.Run("200 is ready", func(t *testing.T) {
		if err := readyCheck(t.Context(), serve(t, ok), time.Second); err != nil {
			t.Errorf("readyCheck = %v, want nil for a 200", err)
		}
	})
	t.Run("503 is not ready", func(t *testing.T) {
		addr := serve(t, func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(http.StatusServiceUnavailable) })
		if err := readyCheck(t.Context(), addr, time.Second); err == nil || !strings.Contains(err.Error(), "503") {
			t.Errorf("readyCheck = %v, want an error naming the status 503", err)
		}
	})
	t.Run("a redirect is not followed", func(t *testing.T) {
		addr := serve(t, func(w http.ResponseWriter, r *http.Request) { http.Redirect(w, r, "/ok", http.StatusFound) })
		if err := readyCheck(t.Context(), addr, time.Second); err == nil || !strings.Contains(err.Error(), "302") {
			t.Errorf("readyCheck = %v, want an error naming the status 302, not the 200 of /ok", err)
		}
	})
	t.Run("a closed port is not ready", func(t *testing.T) {
		ln, err := net.Listen("tcp", "127.0.0.1:0")
		if err != nil {
			t.Fatal(err)
		}
		addr := ln.Addr().String()
		_ = ln.Close()
		if err := readyCheck(t.Context(), addr, time.Second); err == nil {
			t.Errorf("readyCheck(%s) = nil, want the dial error", addr)
		}
	})
	// The client is checked as built, not by a request through a proxy in the
	// environment: net/http reads the proxy variables once per process, so a
	// test that sets them depends on which test sent a request first.
	t.Run("a client without proxy or redirects", func(t *testing.T) {
		c := healthClient(time.Second)
		tr, isTransport := c.Transport.(*http.Transport)
		if !isTransport || tr.Proxy != nil || c.CheckRedirect == nil || c.Timeout != time.Second {
			t.Errorf("healthClient(1s): transport %T (proxy set: %t), redirect check set: %t, timeout %v; "+
				"want an *http.Transport without proxy, a redirect check and 1s", c.Transport, isTransport && tr.Proxy != nil,
				c.CheckRedirect != nil, c.Timeout)
		}
	})
	t.Run("no answer within the timeout", func(t *testing.T) {
		addr := serve(t, func(_ http.ResponseWriter, r *http.Request) { <-r.Context().Done() })
		ctx, cancel := context.WithTimeout(t.Context(), 2*time.Second)
		defer cancel()
		start := time.Now()
		err := readyCheck(ctx, addr, 50*time.Millisecond)
		if took := time.Since(start); err == nil || took >= time.Second {
			t.Errorf("readyCheck with a 50 ms timeout = %v after %v, want an error within 1 s", err, took)
		}
	})
}
