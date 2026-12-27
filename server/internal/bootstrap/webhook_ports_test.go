package bootstrap

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"reflect"
	"slices"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/identity"
	"github.com/open-nerve/NerveProject/server/internal/modules/webhook"
	webhookapp "github.com/open-nerve/NerveProject/server/internal/modules/webhook/app"
	webhookdomain "github.com/open-nerve/NerveProject/server/internal/modules/webhook/domain"
	"github.com/open-nerve/NerveProject/server/internal/modules/workspace"
	"github.com/open-nerve/NerveProject/server/internal/platform/outbound"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// admitting is an admitter that answers err and keeps the URL it was asked.
type admitting struct {
	err  error
	asks *[]string
}

func (a admitting) Admit(_ context.Context, rawURL string) error {
	*a.asks = append(*a.asks, rawURL)
	return a.err
}

// webhookAddresses gives the module its two refusals for the outbound
// client's, however wrapped, each the module's own value, whose words say
// nothing of why; every other answer, nil, the caller's context ended or
// another failure, is as it is (M8 P2b spec §2.10, R3). Host names and
// their resolution are the outbound package's tests' (spec R16): here the
// client answers what each case says.
func TestWebhookAddressesNameTheModulesRefusals(t *testing.T) {
	t.Parallel()
	failure := errors.New("read the interfaces")
	for _, tt := range []struct {
		name      string
		err, want error
	}{
		{"admitted", nil, nil},
		{"refused", outbound.ErrBlocked, webhookdomain.ErrURLNotAllowed},
		{"refused, wrapped", fmt.Errorf("%w: a link-local address", outbound.ErrBlocked), webhookdomain.ErrURLNotAllowed},
		{"unresolvable", outbound.ErrUnresolvable, webhookdomain.ErrURLUnresolvable},
		{"unresolvable, wrapped", fmt.Errorf("%w: no address", outbound.ErrUnresolvable), webhookdomain.ErrURLUnresolvable},
		{"the caller's context ended", context.Canceled, context.Canceled},
		{"another failure", failure, failure},
	} {
		var asks []string
		got := webhookAddresses{client: admitting{err: tt.err, asks: &asks}}.Admit(t.Context(), "http://example.com/hook")
		if got != tt.want || len(asks) != 1 || asks[0] != "http://example.com/hook" {
			t.Errorf("%s: Admit = %v, asking %q; want %v, asking the URL once", tt.name, got, asks, tt.want)
		}
	}
}

// The webhook instance testConfig wires admits the loopback address its
// webhook.allow_cidrs is exactly, and refuses a private one, as the
// module's error: only IP literals, which no resolver answers (spec R16).
func TestWebhookAddressesOfTheWebhookInstance(t *testing.T) {
	t.Parallel()
	client, err := newWebhookOutbound(testConfig(t, unreachableDB, false))
	if err != nil {
		t.Fatal(err)
	}
	addresses := webhookAddresses{client: client}
	for url, want := range map[string]error{"http://127.0.0.1:9/hook": nil, "http://10.0.0.1/hook": webhookdomain.ErrURLNotAllowed,
		"http://169.254.169.254/latest": webhookdomain.ErrURLNotAllowed, "http://127.0.0.2/hook": webhookdomain.ErrURLNotAllowed} {
		if got := addresses.Admit(t.Context(), url); got != want {
			t.Errorf("Admit(%s) = %v; want %v", url, got, want)
		}
	}
}

// webhookSealer seals with the webhook's id, its 16 bytes, as the
// additional data, under identity's sealer of webhook.SecretSealerPurpose:
// what it seals opens with that id and that sealer alone, and its key id
// is the sealer's (M8 P2b spec §2.5, R7). Its Open, a delivery's (M8 P2c
// spec §2.10), opens it so too.
func TestWebhookSealerSealsWithTheWebhooksID(t *testing.T) {
	t.Parallel()
	keys, err := identity.LoadKeys([]byte(testKeyPEM), slog.New(slog.DiscardHandler))
	if err != nil {
		t.Fatal(err)
	}
	sealer, err := keys.Sealer(webhook.SecretSealerPurpose)
	if err != nil {
		t.Fatal(err)
	}
	other, err := keys.Sealer("another purpose")
	if err != nil {
		t.Fatal(err)
	}
	id, another := uuid.NewV7(), uuid.NewV7()
	secret := []byte("nrv_whs_AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8")
	sealed := webhookSealer{sealer: sealer}.Seal(secret, id)
	if opened, err := sealer.Open(sealed, id[:]); err != nil || string(opened) != string(secret) {
		t.Errorf("Open with its id = %q, %v; want the secret", opened, err)
	}
	if _, err := sealer.Open(sealed, another[:]); err == nil {
		t.Error("the sealed secret opened with another webhook's id")
	}
	if _, err := other.Open(sealed, id[:]); err == nil {
		t.Error("the sealed secret opened under another purpose")
	}
	if got := (webhookSealer{sealer: sealer}).KeyID(); got != sealer.KeyID() || got == other.KeyID() {
		t.Errorf("KeyID = %x; want the sealer's %x", got, sealer.KeyID())
	}
	if opened, err := (webhookSealer{sealer: sealer}).Open(sealed, id); err != nil || string(opened) != string(secret) {
		t.Errorf("webhookSealer.Open with its id = %q, %v; want the secret", opened, err)
	}
	if _, err := (webhookSealer{sealer: sealer}).Open(sealed, another); err == nil {
		t.Error("webhookSealer opened the sealed secret with another webhook's id")
	}
	if _, err := (webhookSealer{sealer: other}).Open(sealed, id); err == nil {
		t.Error("webhookSealer opened the sealed secret under another purpose")
	}
}

// postAsked is what a poster was asked to post.
type postAsked struct {
	url    string
	header http.Header
	body   []byte
}

// posting is a poster that answers result and err and keeps what it was asked.
type posting struct {
	result outbound.PostResult
	err    error
	asked  *[]postAsked
}

func (p posting) Post(_ context.Context, rawURL string, header http.Header, body []byte) (outbound.PostResult, error) {
	*p.asked = append(*p.asked, postAsked{rawURL, header, body})
	return p.result, p.err
}

// webhookPoster posts through the outbound client exactly the delivery's headers and body, and gives the module what
// came (M8 P2c spec §2.4, §2.10): the status and the body as they came, 999 too; an address blocked when dialed,
// however wrapped, as blocked, a timeout as timeout, and any other failure as unreachable, which outbound's own are
// (classify). The webhook instance testConfig wires answers a receiver on its 127.0.0.1 literal and blocks a private
// address and a link-local one at dial time: IP literals only, which no resolver answers (spec R18).
func TestWebhookPortsPostAsTheOutboundClientAnswers(t *testing.T) {
	t.Parallel()
	header := map[string]string{"Content-Type": "application/json", "User-Agent": "Nerve-Webhook/test", "X-Nerve-Event": "issue.updated",
		"X-Nerve-Delivery": uuid.NewV7().String(), "X-Nerve-Signature": "t=1,v1=00"}
	for _, tt := range []struct {
		name   string
		result outbound.PostResult
		err    error
		want   webhookapp.Answer
	}{
		{"answered", outbound.PostResult{StatusCode: 999, Body: []byte("odd"), Truncated: true}, nil, webhookapp.Answer{Status: 999, Body: []byte("odd")}},
		{"blocked", outbound.PostResult{}, fmt.Errorf("%w: a link-local address", outbound.ErrBlocked), webhookapp.Answer{Error: webhookapp.ErrorBlocked}},
		{"timed out", outbound.PostResult{}, fmt.Errorf("%w: %w", outbound.ErrTimeout, context.DeadlineExceeded), webhookapp.Answer{Error: webhookapp.ErrorTimeout}},
		{"unreachable", outbound.PostResult{}, outbound.ErrUnreachable, webhookapp.Answer{Error: webhookapp.ErrorUnreachable}},
		{"another failure", outbound.PostResult{}, errors.New("read the interfaces"), webhookapp.Answer{Error: webhookapp.ErrorUnreachable}},
	} {
		var asked []postAsked
		got := webhookPoster{client: posting{result: tt.result, err: tt.err, asked: &asked}}.Post(t.Context(), "http://127.0.0.1:9/hook", header, []byte("{}"))
		if !reflect.DeepEqual(got, tt.want) {
			t.Errorf("%s: Post = %+v; want %+v", tt.name, got, tt.want)
		}
		want := http.Header{}
		for k, v := range header {
			want[k] = []string{v}
		}
		if len(asked) != 1 || asked[0].url != "http://127.0.0.1:9/hook" || !reflect.DeepEqual(asked[0].header, want) || string(asked[0].body) != "{}" {
			t.Errorf("%s: asked %+v; want the URL, the five headers alone and the body", tt.name, asked)
		}
	}

	client, err := newWebhookOutbound(testConfig(t, unreachableDB, false))
	if err != nil {
		t.Fatal(err)
	}
	r := newReceiver(t, answers(http.StatusAccepted, "taken"))
	poster := webhookPoster{client: client}
	if got := poster.Post(t.Context(), r.url("/hook"), header, []byte("{}")); got.Status != http.StatusAccepted || string(got.Body) != "taken" ||
		got.Error != "" || len(r.requests()) != 1 || r.requests()[0].Header.Get("X-Nerve-Event") != "issue.updated" {
		t.Errorf("Post to the receiver = %+v, received %d; want 202 taken, received once with its headers", got, len(r.requests()))
	}
	for _, url := range []string{"http://10.0.0.1/hook", "http://169.254.169.254/latest", "http://127.0.0.2/hook"} {
		if got := poster.Post(t.Context(), url, header, []byte("{}")); got.Error != webhookapp.ErrorBlocked {
			t.Errorf("Post(%s) = %+v; want blocked", url, got)
		}
	}
}

// renderCalls is the render ports of issue, planning and project, each method keeping its call and answering it.
type renderCalls struct{ calls *[]string }

func (r renderCalls) call(method string, reader, id uuid.UUID) (shared.Rendering, error) {
	*r.calls = append(*r.calls, fmt.Sprintf("%s %s %s", method, reader, id))
	return shared.Rendering{Seen: shared.RenderVisible, JSON: []byte(`"` + method + `"`)}, nil
}

func (r renderCalls) RenderIssue(_ context.Context, reader, id uuid.UUID) (shared.Rendering, error) {
	return r.call("RenderIssue", reader, id)
}

func (r renderCalls) RenderComment(_ context.Context, reader, id uuid.UUID) (shared.Rendering, error) {
	return r.call("RenderComment", reader, id)
}

func (r renderCalls) RenderCycle(_ context.Context, reader, id uuid.UUID) (shared.Rendering, error) {
	return r.call("RenderCycle", reader, id)
}

func (r renderCalls) RenderModule(_ context.Context, reader, id uuid.UUID) (shared.Rendering, error) {
	return r.call("RenderModule", reader, id)
}

func (r renderCalls) RenderProject(_ context.Context, reader, id uuid.UUID) (shared.Rendering, error) {
	return r.call("RenderProject", reader, id)
}

// webhookRenderer gives each resource of a delivery to its module's render port by its kind, as the reader, and
// converts nothing (M8 P2c spec §2.9, §2.10, R6, re-106 m9): a work item and a comment to issue's, a cycle and a module
// to planning's, a project to project's; a kind of none is an error, rendered by none.
func TestWebhookPortsRenderByTheResourcesKind(t *testing.T) {
	t.Parallel()
	reader, id := uuid.NewV7(), uuid.NewV7()
	for kind, method := range map[webhookdomain.Kind]string{webhookdomain.KindIssue: "RenderIssue", webhookdomain.KindIssueComment: "RenderComment",
		webhookdomain.KindCycle: "RenderCycle", webhookdomain.KindModule: "RenderModule", webhookdomain.KindProject: "RenderProject"} {
		var calls []string
		ports := renderCalls{calls: &calls}
		got, err := webhookRenderer{issues: ports, plans: ports, projects: ports}.Render(t.Context(), reader, webhookdomain.Resource{Kind: kind, ID: id})
		if err != nil || string(got.JSON) != `"`+method+`"` || !slices.Equal(calls, []string{fmt.Sprintf("%s %s %s", method, reader, id)}) {
			t.Errorf("%s: Render = %s, %v, calls %q; want %s's answer, called once as the reader", kind, got.JSON, err, calls, method)
		}
	}
	var calls []string
	ports := renderCalls{calls: &calls}
	if _, err := (webhookRenderer{issues: ports, plans: ports, projects: ports}).Render(t.Context(), reader, webhookdomain.Resource{Kind: "label", ID: id}); err == nil ||
		len(calls) != 0 {
		t.Errorf("a label: Render = %v, calls %q; want an error and no call", err, calls)
	}
}

// webhookWorkspaces' lock of a workspace's row by its id, a write's on a
// webhook, is FOR SHARE, no stronger and no weaker, which the webhook
// module's writes count on (M8 P2b spec §2.8, R11): a change of a role in
// it or its deletion, FOR NO KEY UPDATE, waits for a write and a write for
// them, while writes in one workspace go on side by side. Its lock by
// slug, a creation's, is FOR NO KEY UPDATE, no stronger and no weaker, so
// that two creations in a workspace run one after the other (M8 P2c spec
// R23); its read takes no lock. Each is taken in a transaction of its own,
// where lockOn reads, from beside it, the strongest lock on acme's row;
// each finds acme.
func TestTheWebhookPortsShareTheWorkspaceRow(t *testing.T) {
	t.Parallel()
	pool := openPool(t, pgtest.NewDatabase(t))
	acme := uuid.NewV7()
	if _, err := pool.Exec(pgtest.Soon(t), "INSERT INTO workspaces (id, name, slug) VALUES ($1, 'Acme', 'acme')", acme); err != nil {
		t.Fatal(err)
	}
	provided := workspace.Provide(pool, protectedAssetReferences())
	ports := webhookWorkspaces{workspaceIDs: workspaceIDs{directory: provided.WorkspaceDirectory}, locks: provided.WorkspaceLocks}
	tx := postgres.NewTxManager(pool, 5*time.Second)
	for _, tt := range []struct {
		name string
		find func(context.Context) (uuid.UUID, bool, error)
		want string
	}{
		{"LockWorkspaceBySlug", func(ctx context.Context) (uuid.UUID, bool, error) { return ports.LockWorkspaceBySlug(ctx, "acme") }, "FOR NO KEY UPDATE"},
		{"ShareWorkspaceByID", func(ctx context.Context) (uuid.UUID, bool, error) {
			found, err := ports.ShareWorkspaceByID(ctx, acme)
			return acme, found, err
		}, "FOR SHARE"},
		{"WorkspaceBySlug", func(ctx context.Context) (uuid.UUID, bool, error) { return ports.WorkspaceBySlug(ctx, "acme") }, "no lock"},
	} {
		err := tx.WithinTx(pgtest.Soon(t), func(ctx context.Context) error {
			id, found, err := tt.find(ctx)
			if err != nil || !found || id != acme {
				return fmt.Errorf("found %s, %t, %v; want acme %s", id, found, err, acme)
			}
			if got := lockOn(t, pool, "workspaces WHERE id = $1", acme); got != tt.want {
				t.Errorf("%s holds acme's row %s; want %s", tt.name, got, tt.want)
			}
			return nil
		})
		if err != nil {
			t.Errorf("%s: %v", tt.name, err)
		}
	}
}
