package outbound

import (
	"context"
	"crypto/x509"
	"errors"
	"fmt"
	"io"
	"maps"
	"math"
	"net"
	"net/http"
	"net/netip"
	"net/url"
	"strconv"
	"strings"
	"time"
)

// Options configures a client's immutable address policy and user agent.
type Options struct {
	AllowCIDRs []netip.Prefix
	// UserAgent is what Get calls itself; Post sends its caller's header.
	UserAgent string
	// ExactLocal lets an allowed address of this host (an interface address,
	// loopback or unspecified) pass only when an allow prefix is exactly its
	// /32 or /128: the webhook instance sets it (M8 P2b spec §2.3, R8).
	ExactLocal bool
}

// Limits bounds one complete GET, including all redirects and decoded bytes.
type Limits struct {
	ConnectTimeout, Timeout time.Duration
	MaxBytes                int64
}

// Response contains the final HTTP response, including non-success statuses.
type Response struct {
	FinalURL     string
	StatusCode   int
	ContentType  string
	CacheControl string
	Body         []byte
}

type resolver interface {
	LookupNetIP(context.Context, string, string) ([]netip.Addr, error)
}

type dependencies struct {
	resolver       resolver
	dial           func(context.Context, string, string) (net.Conn, error)
	interfaceAddrs func() ([]net.Addr, error)
	roots          *x509.CertPool
}

// Client performs requests to policy-approved addresses and adds no
// credential: Get for the link preview, Post with its caller's header.
type Client struct {
	policy    policy
	deps      dependencies
	userAgent string
}

// New snapshots local interface addresses; failure to read them is fatal.
func New(options Options) (*Client, error) {
	return newClient(options, dependencies{
		resolver:       net.DefaultResolver,
		dial:           (&net.Dialer{}).DialContext,
		interfaceAddrs: net.InterfaceAddrs,
	})
}

func newClient(options Options, deps dependencies) (*Client, error) {
	addresses, err := deps.interfaceAddrs()
	if err != nil {
		return nil, fmt.Errorf("read outbound interfaces: %w", err)
	}
	local := make([]netip.Addr, 0, len(addresses))
	for _, address := range addresses {
		prefix, err := netip.ParsePrefix(address.String())
		if err != nil {
			return nil, fmt.Errorf("parse outbound interface: %w", err)
		}
		local = append(local, prefix.Addr())
	}
	p, err := newPolicy(options.AllowCIDRs, local, options.ExactLocal)
	if err != nil {
		return nil, err
	}
	return &Client{policy: p, deps: deps, userAgent: options.UserAgent}, nil
}

// Get follows at most five redirects with a single deadline and byte budget.
func (c *Client) Get(parent context.Context, rawURL string, limits Limits) (Response, error) {
	return c.get(parent, rawURL, limits, true)
}

// GetNoRedirect uses the same DNS and dial policy but never follows a
// Location header. Remote metadata must be served by the declared URL.
func (c *Client) GetNoRedirect(parent context.Context, rawURL string, limits Limits) (Response, error) {
	return c.get(parent, rawURL, limits, false)
}

func (c *Client) get(parent context.Context, rawURL string, limits Limits, follow bool) (Response, error) {
	if limits.ConnectTimeout <= 0 || limits.Timeout <= 0 || limits.MaxBytes <= 0 || limits.MaxBytes == math.MaxInt64 {
		return Response{}, errors.New("outbound limits must be positive and MaxBytes must allow a sentinel byte")
	}
	ctx, cancel := context.WithTimeout(parent, limits.Timeout)
	defer cancel()
	for redirects := 0; ; redirects++ {
		if err := ctx.Err(); err != nil {
			return Response{}, classify(err)
		}
		target, err := parseTarget(rawURL)
		if err != nil {
			return Response{}, err
		}
		transport, closeTransport := c.transport(ctx, limits.ConnectTimeout)
		response, err := c.request(ctx, transport, http.MethodGet, target, http.Header{"User-Agent": {c.userAgent}}, nil)
		if err != nil {
			closeTransport()
			return Response{}, classify(err)
		}
		location := response.Header.Get("Location")
		if isRedirect(response.StatusCode) && location != "" {
			closeTransport()
			_ = response.Body.Close()
			if !follow {
				return Response{}, ErrBlocked
			}
			if redirects == 5 {
				return Response{}, &redirectLimitError{}
			}
			next, err := target.Parse(location)
			if err != nil {
				return Response{}, fmt.Errorf("%w: %w", ErrBlocked, err)
			}
			rawURL = next.String()
			continue
		}
		body, err := io.ReadAll(io.LimitReader(response.Body, limits.MaxBytes+1))
		closeTransport()
		_ = response.Body.Close()
		if err != nil {
			return Response{}, classify(err)
		}
		if int64(len(body)) > limits.MaxBytes {
			return Response{}, ErrTooLarge
		}
		return Response{FinalURL: target.String(), StatusCode: response.StatusCode, ContentType: response.Header.Get("Content-Type"),
			CacheControl: strings.Join(response.Header.Values("Cache-Control"), ","), Body: body}, nil
	}
}

// request sends one request on the transport with the header given and adds
// none of its own: Get gives the link preview's user agent, Post its
// caller's header (M8 P2c spec §2.4).
func (c *Client) request(ctx context.Context, transport *http.Transport, method string, target *url.URL, header http.Header, body io.Reader) (*http.Response, error) {
	request, err := http.NewRequestWithContext(ctx, method, target.String(), body)
	if err != nil {
		return nil, err
	}
	maps.Copy(request.Header, header)
	return transport.RoundTrip(request)
}

// maxHostBytes bounds a URL's host as given, in bytes, once url.Parse has
// decoded it and before anything converts it: net/http converts a host
// that is not ASCII with IDNA right before it dials, a conversion that
// ignores the request's deadline (the limited re-review of M8 P2b, outside
// its scope 1). Punycode costs a label its distinct code points times their
// count; IDNA itself refuses a label of more than 256 code points, but takes
// as many labels as the host has, and this bounds those. It is the webhook
// domain's maxRawHostBytes (webhook/domain/url.go), the same number for the
// same reason (M8 P2c spec R1); a platform package imports no module, so the
// two are not one constant.
const maxHostBytes = 1024

// parseTarget is the syntax check of every hop of Get, of Admit and of
// Post, so its bound on the host holds for a link, a redirect's Location, a
// link preview's icon and a webhook's delivery alike: a refusal is
// ErrBlocked, before any lookup or dial.
func parseTarget(raw string) (*url.URL, error) {
	target, err := url.Parse(raw)
	if err != nil {
		return nil, fmt.Errorf("%w: %w", ErrBlocked, err)
	}
	target.Scheme = strings.ToLower(target.Scheme)
	host := target.Hostname()
	if len(host) > maxHostBytes {
		return nil, ErrBlocked
	}
	if (target.Scheme != "http" && target.Scheme != "https") || host == "" || target.User != nil || target.Opaque != "" || strings.Contains(host, "%") {
		return nil, ErrBlocked
	}
	if strings.HasPrefix(target.Host, "[") || strings.Contains(host, ":") {
		if _, err := netip.ParseAddr(host); err != nil {
			return nil, ErrBlocked
		}
	}
	if port := target.Port(); port != "" {
		if _, err := strconv.ParseUint(port, 10, 16); err != nil {
			return nil, ErrBlocked
		}
	} else if strings.HasSuffix(target.Host, ":") {
		return nil, ErrBlocked
	}
	return target, nil
}

func (c *Client) resolve(ctx context.Context, host string) ([]netip.Addr, error) {
	address, err := netip.ParseAddr(host)
	addresses := []netip.Addr{address}
	if err != nil {
		addresses, err = c.lookupHost(ctx, host)
		if err != nil {
			return nil, classify(err)
		}
	}
	if len(addresses) == 0 {
		return nil, ErrUnreachable
	}
	// Validate every candidate before any connection can be attempted.
	for _, address := range addresses {
		if err := c.policy.check(address); err != nil {
			return nil, err
		}
	}
	return addresses, nil
}

// lookupHost is the addresses the resolver answers for host, each
// IPv4-mapped one without a zone as the IPv4 address it maps. Go's own
// resolver answers a name of the hosts file in that form, and a connection
// to it reaches that IPv4 address, so Admit and Get judge, and Get dials,
// the IPv4 address, as when it is answered as one (the whole-branch review
// of M8 P2b, Minor 1). A zoned answer stays as it is, refused; a mapped
// literal in the URL is no answer and keeps its own rule.
func (c *Client) lookupHost(ctx context.Context, host string) ([]netip.Addr, error) {
	answers, err := c.deps.resolver.LookupNetIP(ctx, "ip", host)
	if err != nil {
		return nil, err
	}
	addresses := make([]netip.Addr, 0, len(answers))
	for _, address := range answers {
		if address.Zone() == "" {
			address = address.Unmap()
		}
		addresses = append(addresses, address)
	}
	return addresses, nil
}

func isRedirect(status int) bool {
	return status == 301 || status == 302 || status == 303 || status == 307 || status == 308
}
