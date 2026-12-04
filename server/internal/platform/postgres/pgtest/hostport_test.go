package pgtest

import (
	"context"
	"errors"
	"fmt"
	"math/rand/v2"
	"strings"
	"syscall"
	"testing"

	"github.com/testcontainers/testcontainers-go"
	tcpostgres "github.com/testcontainers/testcontainers-go/modules/postgres"
)

// errTakenPort is the error s3test's container failed with in main CI
// 42399566014 (attempt 2): the host port Docker picked for its port was
// already bound on the runner. This package's container publishes 5432/tcp
// the same way.
var errTakenPort = errors.New("start container: container start: Error response from daemon: failed to set up container networking: " +
	"driver failed programming external connectivity on endpoint nerve-s3-test-hjxtqy3yheiagvtblsnkngrpjy " +
	"(1195ba7d8970a60653a77d259064b5cbac4bf2e41a4e22aaf72bf70ee23ad4fe): failed to listen on TCP socket: address already in use")

// errDesktopRefusal is Docker Desktop's refusal to publish 5432/tcp, without
// a host IP, on a host port a socket on the Mac held ([::], bound only),
// recorded in M8/P1a T7 (t7-probe-refusal-text-4).
var errDesktopRefusal = errors.New("run postgres: generic container: start container: container start: Error response from daemon: " +
	"ports are not available: exposing port TCP 0.0.0.0:32611 -> 127.0.0.1:0: listen tcp 0.0.0.0:32611: bind: address already in use")

func TestHostPortRefused(t *testing.T) {
	for _, tc := range []struct {
		name string
		err  error
		want bool
	}{
		{"the daemon's refusal of a taken host port", errTakenPort, true},
		{"the same refusal, wrapped", fmt.Errorf("run postgres: generic container: %w", errTakenPort), true},
		{"another refusal of the same step", errors.New("start container: container start: Error response from daemon: " +
			"failed to set up container networking: network 4f1c2e not found"), false},
		// Docker no longer picks the port: this is another process having
		// published the same port first, and a start on a new port gets by.
		{"a host port Docker had already given out", errors.New("start container: container start: Error response from daemon: " +
			"driver failed programming external connectivity on endpoint nerve-pg-x (1195ba7d): Bind for 0.0.0.0:5432 failed: " +
			"port is already allocated"), true},
		{"Docker Desktop's refusal of a port held on the Mac", errDesktopRefusal, true},
		// M6-M8-05 as M8/P1a T7 reproduced it (t7-probe-vm-range): no refusal
		// to start again on; the band keeps Docker from picking such a port.
		{"the wait for a mapped port running out", errors.New("run postgres: generic container: start container: started hook: " +
			"wait until ready: mapped port: check target: retries: 4, port: \"invalid port\", last err: get state: " +
			"Get \"http://%2Fvar%2Frun%2Fdocker.sock/v1.55/containers/a231d8e2/json\": context deadline exceeded"), false},
		{"a port in use elsewhere", errors.New("readied hook: listen tcp 127.0.0.1:5432: bind: address already in use"), false},
		{"no error", nil, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			if got := hostPortRefused(tc.err); got != tc.want {
				t.Fatalf("hostPortRefused(%v) = %t, want %t", tc.err, got, tc.want)
			}
		})
	}
}

// fakeContainer stands in for a container created on port; only its removal
// is used.
type fakeContainer struct {
	testcontainers.Container
	port    int
	removed int
}

func (c *fakeContainer) Terminate(context.Context, ...testcontainers.TerminateOption) error {
	c.removed++
	return nil
}

// scripted is a start answering its calls with a new container each and the
// next of errs, then, past errs, with an error of its own, so that a loop
// that does not stop ends instead of hanging; made lists its containers.
func scripted(errs ...error) (start func(port int) (*tcpostgres.PostgresContainer, error), made *[]*fakeContainer) {
	made = &[]*fakeContainer{}
	return func(port int) (*tcpostgres.PostgresContainer, error) {
		c := &fakeContainer{port: port}
		*made = append(*made, c)
		if len(*made) > len(errs) {
			return &tcpostgres.PostgresContainer{Container: c}, errors.New("started past the script")
		}
		return &tcpostgres.PostgresContainer{Container: c}, errs[len(*made)-1]
	}, made
}

func TestStartPublishedRetriesATakenHostPort(t *testing.T) {
	t.Run("taken twice, then started", func(t *testing.T) {
		start, made := scripted(errTakenPort, errTakenPort, nil)
		c, err := startPublished(start)
		if err != nil || len(*made) != 3 || c == nil || c.Container != (*made)[2] {
			t.Fatalf("got %v, %v after %d starts; want the third container, started", c, err, len(*made))
		}
		for i, m := range *made {
			want := 1
			if i == 2 {
				want = 0
			}
			if m.removed != want {
				t.Errorf("container %d removed %d times, want %d", i+1, m.removed, want)
			}
		}
	})
	t.Run("another error returns at once", func(t *testing.T) {
		other := errors.New("start container: container start: Error response from daemon: no such image")
		start, made := scripted(other)
		c, err := startPublished(start)
		// The caller removes this container, as for any failed start.
		if !errors.Is(err, other) || len(*made) != 1 || c == nil || c.Container != (*made)[0] || (*made)[0].removed != 0 {
			t.Fatalf("got %v, %v after %d starts; want the one container, not removed, and its error", c, err, len(*made))
		}
	})
	t.Run("taken on every start", func(t *testing.T) {
		start, made := scripted(errTakenPort, errTakenPort, errTakenPort)
		c, err := startPublished(start)
		if c != nil || !errors.Is(err, errTakenPort) || !strings.Contains(err.Error(), "3 starts") || len(*made) != 3 {
			t.Fatalf("got %v, %v after %d starts; want no container and the cause after 3 starts", c, err, len(*made))
		}
		for i, m := range *made {
			if m.removed != 1 {
				t.Errorf("container %d removed %d times, want 1", i+1, m.removed)
			}
		}
	})
}

func TestStartPublishedGivesEachStartANewPort(t *testing.T) {
	start, made := scripted(errTakenPort, errTakenPort, nil)
	if _, err := startPublished(start); err != nil || len(*made) != 3 {
		t.Fatalf("got %v after %d starts; want a start after two refusals", err, len(*made))
	}
	seen := map[int]bool{}
	for i, m := range *made {
		if m.port < hostPortFirst || m.port > hostPortLast || seen[m.port] {
			t.Errorf("start %d on port %d; want each start on a new port in [%d, %d]", i+1, m.port, hostPortFirst, hostPortLast)
		}
		seen[m.port] = true
	}
}

// script answers the candidates in turn, then 0, which lies outside the band.
func script(candidates ...int) func() int {
	return func() int {
		if len(candidates) == 0 {
			return 0
		}
		next := candidates[0]
		candidates = candidates[1:]
		return next
	}
}

func anyPort(int) bool { return true }

// freshPorts returns n ports of the band that this process has not handed
// out and that bind now, so that the cases below hold as well when go test
// -count runs them again in the same process. It looks from a random port of
// the band on and around it: go test may run pgtest's cases and s3test's at
// once, in two processes that would otherwise both take the band's first
// ports.
func freshPorts(t *testing.T, n int) []int {
	t.Helper()
	given.Lock()
	defer given.Unlock()
	const size = hostPortLast - hostPortFirst + 1
	from := rand.IntN(size)
	var ports []int
	for i := range size {
		if len(ports) == n {
			break
		}
		if port := hostPortFirst + (from+i)%size; !given.ports[port] && bindable(port) {
			ports = append(ports, port)
		}
	}
	if len(ports) < n {
		t.Fatalf("%d fresh ports in [%d, %d], want %d", len(ports), hostPortFirst, hostPortLast, n)
	}
	return ports
}

// hold binds port on 127.0.0.1, without listening, until the test ends.
func hold(t *testing.T, port int) {
	t.Helper()
	fd, err := syscall.Socket(syscall.AF_INET, syscall.SOCK_STREAM, 0)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = syscall.Close(fd) })
	if err := syscall.Bind(fd, &syscall.SockaddrInet4{Port: port, Addr: [4]byte{127, 0, 0, 1}}); err != nil {
		t.Fatal(err)
	}
}

func TestPickGivesPortsInTheBandOnly(t *testing.T) {
	inBand := freshPorts(t, 1)[0]
	got, err := pick(script(0, 49152, 55000, 60999, 65535, inBand), anyPort)
	if err != nil || got != inBand {
		t.Fatalf("pick = %d, %v; want %d, the one candidate in [%d, %d]", got, err, inBand, hostPortFirst, hostPortLast)
	}
}

func TestPickSkipsAPortHeldOnTheHost(t *testing.T) {
	ports := freshPorts(t, 2)
	held, free := ports[0], ports[1]
	hold(t, held)
	got, err := pick(script(held, free), bindable)
	if err != nil || got != free {
		t.Fatalf("pick = %d, %v; want %d, not %d, which a socket on the host holds", got, err, free, held)
	}
}

func TestPickNeverGivesAPortTwice(t *testing.T) {
	ports := freshPorts(t, 2)
	next := script(ports[0], ports[0], ports[1])
	if first, err := pick(next, anyPort); err != nil || first != ports[0] {
		t.Fatalf("first pick = %d, %v; want %d", first, err, ports[0])
	}
	if second, err := pick(next, anyPort); err != nil || second != ports[1] {
		t.Fatalf("second pick = %d, %v; want %d, not %d again", second, err, ports[1], ports[0])
	}
}
