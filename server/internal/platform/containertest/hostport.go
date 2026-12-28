// Package containertest starts the containers of the tests that need one, each
// on a host port that is free: pgtest's PostgreSQL and s3test's object
// storage. Only tests and the packages that help them import it (archtest).
package containertest

import (
	"context"
	"errors"
	"fmt"
	"math/rand/v2"
	"strings"
	"sync"
	"syscall"
	"time"

	"github.com/testcontainers/testcontainers-go"
)

// hostPortFirst and hostPortLast bound the host ports a test container
// publishes on. The band lies below the ephemeral ports of macOS
// (49152–65535), Docker Desktop's VM (55000–65535) and Linux (32768–60999),
// where outgoing connections hold ports. A port Docker Desktop picked there
// could be one the Mac held already: the forward then failed without a word
// and the start waited out its deadline (M6-M8-05).
const hostPortFirst, hostPortLast = 20000, 32767

// startAttempts bounds the starts of one container whose host port Docker
// refuses (hostPortRefused); pickAttempts bounds the candidates of one pick.
const startAttempts, pickAttempts = 3, 100

// given is the set of host ports this process has handed out. Each other
// process keeps its own, every test package running in one: they draw at
// random from the band too, and of two that publish the same port at once
// Docker refuses one, which starts again on a new port.
var given = struct {
	sync.Mutex
	ports map[int]bool
}{ports: map[int]bool{}}

// pickHostPort returns a port drawn uniformly at random from the band that
// this process has not handed out and that binds now on 127.0.0.1 and
// 0.0.0.0.
func pickHostPort() (int, error) {
	return pick(func() int { return hostPortFirst + rand.IntN(hostPortLast-hostPortFirst+1) }, bindable) //nolint:gosec // a free port, not a secret
}

// pick returns the first of at most pickAttempts candidates that lies in the
// band, has not been handed out and is bindable, and records it as handed
// out.
func pick(candidate func() int, bindable func(int) bool) (int, error) {
	given.Lock()
	defer given.Unlock()
	for range pickAttempts {
		port := candidate()
		if port < hostPortFirst || port > hostPortLast || given.ports[port] || !bindable(port) {
			continue
		}
		given.ports[port] = true
		return port, nil
	}
	return 0, fmt.Errorf("no free host port in [%d, %d] among %d candidates", hostPortFirst, hostPortLast, pickAttempts)
}

// bindable reports whether port binds now on 127.0.0.1 and on 0.0.0.0. It
// binds without listening, so that the Mac's firewall does not ask to accept
// incoming connections, and without SO_REUSEADDR, so that a port another
// socket holds fails to bind.
func bindable(port int) bool {
	for _, ip := range [][4]byte{{127, 0, 0, 1}, {0, 0, 0, 0}} {
		if bindOnce(ip, port) != nil {
			return false
		}
	}
	return true
}

// bindOnce binds a TCP socket on ip:port and closes it. As package net does,
// it marks the socket close-on-exec under syscall.ForkLock, so that a child
// started meanwhile does not inherit the socket and hold the port.
func bindOnce(ip [4]byte, port int) error {
	syscall.ForkLock.RLock()
	fd, err := syscall.Socket(syscall.AF_INET, syscall.SOCK_STREAM, 0)
	if err == nil {
		syscall.CloseOnExec(fd)
	}
	syscall.ForkLock.RUnlock()
	if err != nil {
		return err
	}
	defer func() { _ = syscall.Close(fd) }()
	return syscall.Bind(fd, &syscall.SockaddrInet4{Port: port, Addr: ip})
}

// container is what a start answers, the zero value for none.
type container interface {
	comparable
	Terminate(context.Context, ...testcontainers.TerminateOption) error
}

// StartPublished calls start, which creates and starts a container that
// publishes a port on the host port it is given, with a port from
// pickHostPort until it succeeds or fails otherwise than by hostPortRefused,
// at most startAttempts times in all, each on a new port. It removes each
// container refused that way before the next start, and after the last
// answers no container and the last refusal. Any other error returns at
// once, with its container, which the caller removes as before.
func StartPublished[C container](start func(port int) (C, error)) (C, error) {
	var none C
	for attempt := 1; ; attempt++ {
		port, err := pickHostPort()
		if err != nil {
			return none, err
		}
		c, err := start(port)
		if err == nil || !hostPortRefused(err) {
			return c, err
		}
		if c != none {
			// The start may have used up the caller's context: the removal
			// owns a fresh bounded one.
			ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
			removeErr := c.Terminate(ctx)
			cancel()
			if removeErr != nil {
				return none, errors.Join(err, fmt.Errorf("remove container refused its host port: %w", removeErr))
			}
		}
		if attempt == startAttempts {
			return none, fmt.Errorf("host port refused on all %d starts: %w", startAttempts, err)
		}
	}
}

// hostPortRefused reports whether err is Docker refusing to publish a
// container's port on the host port asked for, because that port is bound
// already: on the host (Linux: the bind's errno at the port-publishing step;
// Docker Desktop: its listen on the Mac, "ports are not available"), or to
// a container another process published on the same port first ("port is
// already allocated"). The daemon's cause reaches the client only as message
// text, so the text is matched.
func hostPortRefused(err error) bool {
	if err == nil {
		return false
	}
	text := err.Error()
	if strings.Contains(text, "port is already allocated") {
		return true
	}
	return strings.Contains(text, "address already in use") &&
		(strings.Contains(text, "programming external connectivity") || strings.Contains(text, "ports are not available"))
}
