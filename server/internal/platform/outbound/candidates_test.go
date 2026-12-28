package outbound

import (
	"context"
	"errors"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"net/netip"
	"slices"
	"testing"
	"time"
)

// silentDial dials the candidates at silent as a network that drops what is
// sent to them: neither an answer nor a refusal comes until the dial's context
// ends. The others it dials as deps does. It reports each candidate dialled.
func silentDial(deps *dependencies, dialled chan<- string, silent ...string) {
	dial := deps.dial
	deps.dial = func(ctx context.Context, network, address string) (net.Conn, error) {
		dialled <- address
		if slices.Contains(silent, address) {
			<-ctx.Done()
			return nil, ctx.Err()
		}
		return dial(ctx, network, address)
	}
}

func candidates(deps *dependencies, addresses ...string) {
	var answer []netip.Addr
	for _, address := range addresses {
		answer = append(answer, netip.MustParseAddr(address))
	}
	deps.resolver = resolverFunc(func(context.Context, string, string) ([]netip.Addr, error) { return answer, nil })
}

// A host's first address may be one that neither answers nor refuses, an IPv6
// one where IPv6 goes nowhere: it takes its share of the time to connect, or
// of the request's when less of that is left, and the next address is dialled
// in what remains. Only the candidates are dialled, in their order.
func TestASilentCandidateLeavesTimeForTheNext(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { _, _ = io.WriteString(w, "reached") }))
	defer server.Close()
	for name, limits := range map[string]Limits{
		"the time to connect": testLimits(),
		"the request's time":  {ConnectTimeout: 10 * time.Second, Timeout: 1200 * time.Millisecond, MaxBytes: 1024},
	} {
		deps := fixtureDeps(t, server.Listener.Addr().String())
		candidates(&deps, "2606:4700::1111", "1.1.1.1")
		dialled := make(chan string, 4)
		silentDial(&deps, dialled, "[2606:4700::1111]:80")

		response, err := fixtureClient(t, deps).Get(t.Context(), "http://preview.test/", limits)

		if err != nil || string(response.Body) != "reached" {
			t.Errorf("%s: Get() = %q, %v; want the second address's answer", name, response.Body, err)
			continue
		}
		if len(dialled) != 2 || <-dialled != "[2606:4700::1111]:80" || <-dialled != "1.1.1.1:80" {
			t.Errorf("%s: want each candidate dialled once, in order", name)
		}
	}
}

// Where IPv6 goes nowhere, all of a host's IPv6 addresses are silent, and there
// may be more of them than the time to connect has room for: the second dial is
// of an IPv4 one already. The same holds the other way round.
func TestSilentCandidatesOfOneKindLeaveTheOtherItsTurn(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { _, _ = io.WriteString(w, "reached") }))
	defer server.Close()
	six := []string{"2606:4700::1111", "2606:4700::1001", "2606:4700::1112", "2606:4700::1002", "2606:4700::1113"}
	four := []string{"8.8.8.8", "8.8.4.4", "9.9.9.9", "1.0.0.1", "149.112.112.112"}
	for _, tt := range []struct {
		name          string
		silent        []string
		answers, then string
	}{
		{"IPv6", six, "1.1.1.1", "1.1.1.1:80"},
		{"IPv4", four, "2606:4700::1111", "[2606:4700::1111]:80"},
	} {
		t.Run(tt.name, func(t *testing.T) {
			deps := fixtureDeps(t, server.Listener.Addr().String())
			candidates(&deps, append(slices.Clone(tt.silent), tt.answers)...)
			var silent []string
			for _, address := range tt.silent {
				silent = append(silent, net.JoinHostPort(address, "80"))
			}
			dialled := make(chan string, 8)
			silentDial(&deps, dialled, silent...)

			response, err := fixtureClient(t, deps).Get(t.Context(), "http://preview.test/", testLimits())

			if err != nil || string(response.Body) != "reached" {
				t.Errorf("silent %s: Get() = %q, %v; want the answer of the one other address", tt.name, response.Body, err)
				return
			}
			if len(dialled) != 2 || <-dialled != silent[0] || <-dialled != tt.then {
				t.Errorf("silent %s: want its first address dialled, and then the other kind's", tt.name)
			}
		})
	}
}

// The resolver's first address stays the first, and each kind keeps its order.
func TestInTurn(t *testing.T) {
	for _, tt := range []struct{ addresses, want []string }{
		{nil, nil},
		{[]string{"1.1.1.1"}, []string{"1.1.1.1"}},
		{[]string{"8.8.8.8", "1.1.1.1"}, []string{"8.8.8.8", "1.1.1.1"}},
		{[]string{"::1", "::2", "::3", "8.8.8.8", "1.1.1.1"}, []string{"::1", "8.8.8.8", "::2", "1.1.1.1", "::3"}},
		{[]string{"8.8.8.8", "::1", "::2", "::3"}, []string{"8.8.8.8", "::1", "::2", "::3"}},
		{[]string{"8.8.8.8", "::2", "1.1.1.1", "::1"}, []string{"8.8.8.8", "::2", "1.1.1.1", "::1"}},
	} {
		var addresses, want []netip.Addr
		for _, address := range tt.addresses {
			addresses = append(addresses, netip.MustParseAddr(address))
		}
		for _, address := range tt.want {
			want = append(want, netip.MustParseAddr(address))
		}
		if got := inTurn(addresses); !slices.Equal(got, want) {
			t.Errorf("inTurn(%v) = %v, want %v", addresses, got, want)
		}
	}
}

// The time to connect stays one for all the candidates: silent ones together
// take that time and not a multiple of it, and a caller who goes away ends the
// request while one is dialled.
func TestSilentCandidatesEndWithTheTimeToConnect(t *testing.T) {
	deps := fixtureDeps(t, "")
	candidates(&deps, "8.8.8.8", "1.1.1.1", "9.9.9.9")
	dialled := make(chan string, 8)
	silentDial(&deps, dialled, "8.8.8.8:80", "1.1.1.1:80", "9.9.9.9:80")
	c := fixtureClient(t, deps)

	started := time.Now()
	_, err := c.Get(t.Context(), "http://preview.test/", testLimits())
	if took, limit := time.Since(started), testLimits().ConnectTimeout; !errors.Is(err, ErrTimeout) || took < limit || took >= 2*limit {
		t.Errorf("Get() = %v after %v; want ErrTimeout at the time to connect, %v", err, took, limit)
	}

	for len(dialled) > 0 {
		<-dialled
	}
	ctx, cancel := context.WithCancel(t.Context())
	defer cancel()
	result := make(chan error, 1)
	go func() { _, err := c.Get(ctx, "http://preview.test/", testLimits()); result <- err }()
	<-dialled
	cancel()
	if err := <-result; !errors.Is(err, ErrTimeout) || !errors.Is(err, context.Canceled) {
		t.Errorf("Get() of a caller who went away = %v, want his cancellation", err)
	}
}

// Each candidate has an equal part of the time left, and at least
// minDialTime, which the last ones then go without; never more than is left.
func TestDialDeadline(t *testing.T) {
	now := time.Now()
	for _, tt := range []struct {
		left      time.Duration
		remaining int
		want      time.Duration
	}{
		{2 * time.Second, 1, 2 * time.Second},
		{2 * time.Second, 2, time.Second},
		{10 * time.Second, 4, 2500 * time.Millisecond},
		{2 * time.Second, 8, minDialTime},
		{300 * time.Millisecond, 3, 300 * time.Millisecond},
		{-time.Second, 2, -time.Second},
	} {
		if got := dialDeadline(now, now.Add(tt.left), tt.remaining).Sub(now); got != tt.want {
			t.Errorf("%v left for %d candidates: the first has %v, want %v", tt.left, tt.remaining, got, tt.want)
		}
	}
}
