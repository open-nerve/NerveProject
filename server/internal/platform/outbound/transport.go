package outbound

import (
	"context"
	"crypto/tls"
	"net"
	"net/http"
	"net/netip"
	"sync"
	"time"
)

// minDialTime is the least a candidate's dial is given while there is as much
// left: a round trip to anywhere, with room. net.Dialer's own least, 2 s, is
// all the time the link preview has to connect.
const minDialTime = 500 * time.Millisecond

// dialDeadline is when the dial of the first of remaining candidates gives up,
// so that one that neither answers nor refuses leaves time for the ones after
// it: at its equal part of the time from now to deadline, as net.Dialer shares
// the time among the addresses of a name. When the parts are shorter than
// minDialTime, the first have that and the last go without.
func dialDeadline(now, deadline time.Time, remaining int) time.Time {
	left := deadline.Sub(now)
	return now.Add(min(left, max(left/time.Duration(remaining), minDialTime)))
}

// inTurn is addresses with the IPv6 and the IPv4 ones in turn, each kind in the
// resolver's order and its first address still the first (RFC 8305, section 4).
// Where one kind goes nowhere all of its addresses are silent, and one after
// another they would take the time to connect before the other kind has a turn.
func inTurn(addresses []netip.Addr) []netip.Addr {
	var kinds [2][]netip.Addr // the first address's, and the other
	for _, address := range addresses {
		kind := 0
		if address.Is4() != addresses[0].Is4() {
			kind = 1
		}
		kinds[kind] = append(kinds[kind], address)
	}
	turns := make([]netip.Addr, 0, len(addresses))
	for i := range addresses {
		for _, kind := range kinds {
			if i < len(kind) {
				turns = append(turns, kind[i])
			}
		}
	}
	return turns
}

func (c *Client) transport(requestContext context.Context, timeout time.Duration) (*http.Transport, func()) {
	var mutex sync.Mutex
	var connections []net.Conn
	closed := false
	connect := func(canonicalAddress string, secure bool) (net.Conn, error) {
		// Transport supplies the same IDNA hostname it uses for the HTTP Host.
		host, port, err := net.SplitHostPort(canonicalAddress)
		if err != nil {
			return nil, err
		}
		addresses, err := c.resolve(requestContext, host)
		if err != nil {
			return nil, err
		}
		addresses = inTurn(addresses)
		// The same connect budget bounds all candidate dials and the TLS
		// handshake. A dial has its share of it; the handshake, with an address
		// that has answered, all that is left.
		ctx, cancel := context.WithTimeout(requestContext, timeout)
		defer cancel()
		deadline, _ := ctx.Deadline() // the request's own, when that comes first
		var last error
		for i, address := range addresses {
			dialing, dialed := context.WithDeadline(ctx, dialDeadline(time.Now(), deadline, len(addresses)-i))
			conn, err := c.deps.dial(dialing, "tcp", net.JoinHostPort(address.String(), port))
			dialed()
			if err != nil {
				last = err
				continue
			}
			mutex.Lock()
			if closed {
				mutex.Unlock()
				_ = conn.Close()
				return nil, context.Canceled
			}
			connections = append(connections, conn)
			mutex.Unlock()
			if !secure {
				return conn, nil
			}
			tlsConn := tls.Client(conn, &tls.Config{
				MinVersion: tls.VersionTLS12,
				ServerName: host,
				RootCAs:    c.deps.roots,
			})
			if err := tlsConn.HandshakeContext(ctx); err != nil {
				_ = conn.Close()
				last = err
				continue
			}
			return tlsConn, nil
		}
		return nil, last
	}
	transport := &http.Transport{
		Proxy:             nil,
		DisableKeepAlives: true,
		DialContext:       func(_ context.Context, _, address string) (net.Conn, error) { return connect(address, false) },
		DialTLSContext:    func(_ context.Context, _, address string) (net.Conn, error) { return connect(address, true) },
		// A response's headers are read up to 32 KiB, the S3 transport's
		// bound, not net/http's 10 MiB; more fails the request (M8 P2c
		// spec §2.1).
		MaxResponseHeaderBytes: 32 << 10,
	}
	closeTransport := func() {
		mutex.Lock()
		closed = true
		for _, conn := range connections {
			_ = conn.Close()
		}
		connections = nil
		mutex.Unlock()
		transport.CloseIdleConnections()
	}
	return transport, closeTransport
}
