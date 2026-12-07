package outbound

import (
	"bytes"
	"context"
	"io"
	"net/http"
	"time"
)

// postLimit bounds one whole Post: the lookup and dial at dial time, the TLS
// handshake, sending the request and reading the answer; a caller's earlier
// deadline wins (M8 P2c spec §2.4).
const postLimit = 10 * time.Second

// postBodyBytes is how much of an answer's body a Post keeps.
const postBodyBytes = 4 << 10

// PostResult is the answer to one Post. StatusCode is the three digits
// net/http read, 0–999, unfiltered; Body is at most the first 4 KiB of the
// answer's body; Truncated reports there was more, or that the body failed
// or stalled after the status had arrived.
type PostResult struct {
	StatusCode int
	Body       []byte
	Truncated  bool
}

// Post sends body in one POST with exactly the caller's header, on Get's
// path: parseTarget's syntax and host bound, then, when net/http dials, the
// lookup and the policy over every candidate, the pinned dial and TLS (M8
// P2c spec §2.4; M8 design §3.5). It follows no redirect: a 3xx is an answer
// like any other. Errors are classify's: ErrBlocked, ErrTimeout or
// ErrUnreachable. Once the status has arrived it stands: a body that then
// fails or stalls is kept as far as it came and marked Truncated, not an
// error, so a receiver that answers 200 and trickles its body is not sent
// the delivery again (re-106 m12).
func (c *Client) Post(parent context.Context, rawURL string, header http.Header, body []byte) (PostResult, error) {
	ctx, cancel := context.WithTimeout(parent, postLimit)
	defer cancel()
	target, err := parseTarget(rawURL)
	if err != nil {
		return PostResult{}, err
	}
	transport, closeTransport := c.transport(ctx, postLimit)
	defer closeTransport()
	// The header is the caller's whole set: net/http adds no Accept-Encoding,
	// so the answer is kept as the receiver sent it.
	transport.DisableCompression = true
	response, err := c.request(ctx, transport, http.MethodPost, target, header, bytes.NewReader(body))
	if err != nil {
		return PostResult{}, classify(err)
	}
	defer func() { _ = response.Body.Close() }()
	kept, err := io.ReadAll(io.LimitReader(response.Body, postBodyBytes+1))
	return PostResult{
		StatusCode: response.StatusCode,
		Body:       kept[:min(len(kept), postBodyBytes)],
		Truncated:  err != nil || len(kept) > postBodyBytes,
	}, nil
}
