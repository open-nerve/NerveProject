package bootstrap

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/identity"
	"github.com/open-nerve/NerveProject/server/internal/modules/webhook"
	webhookdomain "github.com/open-nerve/NerveProject/server/internal/modules/webhook/domain"
	"github.com/open-nerve/NerveProject/server/internal/modules/workspace"
	"github.com/open-nerve/NerveProject/server/internal/platform/outbound"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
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
	client, err := newWebhookOutbound(testConfig(t, unreachableDB, false), "test")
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
// is the sealer's (M8 P2b spec §2.5, R7).
func TestWebhookSealerSealsWithTheWebhooksID(t *testing.T) {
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
}

// webhookWorkspaces' two locks of a workspace's row are FOR SHARE, no
// stronger and no weaker, which the webhook module's writes count on (M8
// P2b spec §2.8, R11): a change of a role in it or its deletion, FOR NO
// KEY UPDATE, waits for a write and a write for them, while writes in one
// workspace go on side by side; its read takes no lock. Each is taken in a
// transaction of its own, where lockOn reads, from beside it, the
// strongest lock on acme's row; each finds acme.
func TestTheWebhookPortsShareTheWorkspaceRow(t *testing.T) {
	pool := openPool(t, pgtest.NewDatabase(t))
	acme := uuid.NewV7()
	if _, err := pool.Exec(pgtest.Soon(t), "INSERT INTO workspaces (id, name, slug) VALUES ($1, 'Acme', 'acme')", acme); err != nil {
		t.Fatal(err)
	}
	ports := webhookWorkspaces{directory: workspace.Provide(pool, protectedAssetReferences()).WorkspaceDirectory}
	tx := postgres.NewTxManager(pool, 5*time.Second)
	for _, tt := range []struct {
		name string
		find func(context.Context) (uuid.UUID, bool, error)
		want string
	}{
		{"ShareWorkspaceBySlug", func(ctx context.Context) (uuid.UUID, bool, error) { return ports.ShareWorkspaceBySlug(ctx, "acme") }, "FOR SHARE"},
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
