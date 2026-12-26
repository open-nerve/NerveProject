package bootstrap

import (
	"context"
	"fmt"
	"net/http"
	"slices"
	"sync"
	"sync/atomic"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/open-nerve/NerveProject/server/internal/modules/asset/domain"
	identitypg "github.com/open-nerve/NerveProject/server/internal/modules/identity/adapter/postgres"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver/apitest"
)

// assetWrite is a write of the asset module as
// TestEachAssetWriteTakesTheAccessLockOrder sends it: its operation, its
// method and its path as the contract has them; request, the path it sends, a
// path of that pattern (pathOf), on a row it makes on draft, with its body and
// the asset the path names (none for a creation); the answer it gets; and
// assets, for each of its transactions (Access.Within) in turn, how many asset
// rows it locks after its host's (hostLinks).
type assetWrite struct {
	op, method, path string
	request          func(t *testing.T, w issueWorld, draft uuid.UUID) (target, body string, named uuid.UUID)
	want             int
	assets           []int
}

// assetWrites are the asset module's writes on a draft in Web (M5 P2 spec 2;
// M8 P5 spec §2.4 item 2): a preparation, which names no asset; the deletion
// of an asset prepared there; its completion, whose reservation and
// publication are a transaction each, around the seal of its content; and a
// copy of an asset uploaded there to the draft again, whose first transaction
// locks the source, and whose second, after the seal of the copy's content,
// the source and the copy, in id order.
var assetWrites = []assetWrite{
	{op: "createAsset", method: http.MethodPost, path: "/api/v0/assets", want: http.StatusCreated, assets: []int{0},
		request: func(_ *testing.T, _ issueWorld, draft uuid.UUID) (string, string, uuid.UUID) {
			return "/api/v0/assets", assetPrepareBody("DRAFT_ISSUE_ATTACHMENT", assetScopeBody("draft", draft), "order.txt", "text/plain", 5), uuid.Nil()
		}},
	{op: "deleteAsset", method: http.MethodDelete, path: "/api/v0/assets/{asset_id}", want: http.StatusNoContent, assets: []int{1},
		request: func(t *testing.T, w issueWorld, draft uuid.UUID) (string, string, uuid.UUID) {
			id := prepareAssetHTTP(t, w, "alice", "DRAFT_ISSUE_ATTACHMENT", assetScopeBody("draft", draft), "order.txt", "text/plain", 5).Asset.ID
			return "/api/v0/assets/" + id.String(), "", id
		}},
	{op: "completeAsset", method: http.MethodPost, path: "/api/v0/assets/{asset_id}/complete", want: http.StatusOK, assets: []int{1, 1},
		request: func(t *testing.T, w issueWorld, draft uuid.UUID) (string, string, uuid.UUID) {
			prepared := prepareAssetHTTP(t, w, "alice", "DRAFT_ISSUE_ATTACHMENT", assetScopeBody("draft", draft), "order.txt", "text/plain", 5)
			putAssetHTTP(t, w, prepared, []byte("order"), http.StatusNoContent)
			return completeAssetPath(prepared.Asset.ID), `{}`, prepared.Asset.ID
		}},
	{op: "duplicateAsset", method: http.MethodPost, path: "/api/v0/assets/{asset_id}/duplicate", want: http.StatusCreated, assets: []int{1, 2},
		request: func(t *testing.T, w issueWorld, draft uuid.UUID) (string, string, uuid.UUID) {
			scope := assetScopeBody("draft", draft)
			id := uploadedAssetHTTP(t, w, "alice", "DRAFT_ISSUE_ATTACHMENT", scope, "order.txt", "text/plain", []byte("order")).Asset.ID
			return duplicateAssetPath(id), fmt.Sprintf(`{"purpose":"DRAFT_ISSUE_ATTACHMENT","scope":%s}`, scope), id
		}},
}

// assetLink is a row a write's transaction locks: its table, the row's id and
// the lock the write takes of it.
type assetLink struct {
	table string
	id    uuid.UUID
	lock  string
}

// hostLinks are the rows Access.Within locks of alice's write on a draft in
// Web before any asset's, in its transaction, in this order: her own row FOR
// NO KEY UPDATE, acme's FOR SHARE, Web's FOR NO KEY UPDATE and the draft's FOR
// UPDATE; then each asset it names, in id order, FOR UPDATE.
func hostLinks(w issueWorld, draft uuid.UUID) []assetLink {
	return []assetLink{{"users", w.ids["alice"], "FOR NO KEY UPDATE"}, {"workspaces", w.acme, "FOR SHARE"},
		{"projects", w.web, "FOR NO KEY UPDATE"}, {"draft_issues", draft, "FOR UPDATE"}}
}

// Each write of the asset module, as bootstrap wires it, takes the access
// lock order in each of its transactions (Access.Within; M5 P2 spec 2, M8 P5
// spec §2.4, R2): alice's row, her host's workspace, its project, its draft,
// then the assets it names, each at its lock (hostLinks), and writes nothing
// before the last. Every write of the contract tagged asset has its row here
// (assetWrites), which a write without one fails before any database. Each
// write, on a draft in Web of the asset world (newAssetCompleteWorld), its
// rows made first: other transactions hold each row of the chain at a lock
// that the write's waits for, the workspace's FOR NO KEY UPDATE, every other
// FOR SHARE. alice's write waits for each in turn, the chain's order: while it
// waits for one, it holds no table's ROW EXCLUSIVE lock (requestWrittenTables)
// and each row before it at its lock, no weaker and no stronger
// (requestRowLock); the row is released and the write goes on to the next. A
// write of two transactions stops at the seal of its content between them
// (controlledAssetSeal), whose content is the asset its second locks among the
// others; the chain is held again, and the seal let go. After the last row,
// the write answers as the contract says.
func TestEachAssetWriteTakesTheAccessLockOrder(t *testing.T) {
	t.Parallel()
	checkAssetWriteDirectory(t, apitest.Load(t))
	var armed atomic.Bool
	seals := make(chan *assetSealAttempt, 1)
	w, _ := newAssetCompleteWorld(t, func(c *assetComponents) {
		base, controlled := c.store, controlledAssetSeal(c.store, seals)
		c.sealing.Sealer = assetSealFunc(func(ctx context.Context, src, dst domain.ObjectKey, etag string) (domain.ObjectInfo, error) {
			if armed.Load() {
				return controlled(ctx, src, dst, etag)
			}
			return base.Seal(ctx, src, dst, etag)
		})
	})
	waitForStartupRuns(t, w.pool)
	draft := createDraftHTTP(t, w, "alice", fmt.Sprintf(`{"project_id":%q,"payload":{"name":"Lock order"}}`, w.web)).ID
	for _, aw := range assetWrites {
		t.Run(aw.op, func(t *testing.T) { aw.checkAccessLocks(t, w, draft, seals, &armed) })
	}
}

// checkAssetWriteDirectory fails, before any database, a row of assetWrites
// that sends another operation than its own, and a directory that is not the
// contract's writes tagged asset.
func checkAssetWriteDirectory(t *testing.T, contract *apitest.Contract) {
	t.Helper()
	var ops []string
	for _, row := range assetWrites {
		ops = append(ops, row.op)
		if !slices.ContainsFunc(contract.Operations(), func(o apitest.Operation) bool {
			return o.ID == row.op && o.Method == row.method && o.Path == row.path
		}) {
			t.Fatalf("%s sends %s %s outside its contract", row.op, row.method, row.path)
		}
	}
	slices.Sort(ops)
	if want := writesOn(contract.Operations(), "asset"); !slices.Equal(ops, want) {
		t.Fatalf("the asset writes here are %q, want every tagged non-GET asset write %q", ops, want)
	}
}

// checkAccessLocks sends aw's request, its rows made first, the seals of its
// content held from then on (armed), and walks each of its transactions'
// chains.
func (aw assetWrite) checkAccessLocks(t *testing.T, w issueWorld, draft uuid.UUID, seals <-chan *assetSealAttempt, armed *atomic.Bool) {
	t.Helper()
	target, body, named := aw.request(t, w, draft)
	if !pathOf(aw.path, target) {
		t.Fatalf("%s's row sends %s %s, not a path of %s", aw.op, aw.method, target, aw.path)
	}
	armed.Store(true)
	defer armed.Store(false)
	var assets []uuid.UUID
	if named != uuid.Nil() {
		assets = append(assets, named)
	}
	chain := func(tx int) []assetLink {
		links := hostLinks(w, draft)
		for _, id := range assets {
			links = append(links, assetLink{"file_assets", id, "FOR UPDATE"})
		}
		if got := len(links) - len(hostLinks(w, draft)); got != aw.assets[tx] {
			t.Fatalf("%s's transaction %d locks %d assets, %v; its row declares %d", aw.op, tx, got, assets, aw.assets[tx])
		}
		return links
	}
	hold := func(links []assetLink) []pgx.Tx {
		held := make([]pgx.Tx, len(links))
		for n, link := range links {
			lock := "FOR SHARE" // which FOR NO KEY UPDATE and FOR UPDATE wait for
			if link.lock == "FOR SHARE" {
				lock = "FOR NO KEY UPDATE"
			}
			held[n] = holding(t, w.pool, "SELECT id FROM "+link.table+" WHERE id = $1 "+lock, link.id)
		}
		return held
	}
	// Once the holds are released, the cleanup waits for the write, so that a
	// row that fails leaves none running into the next.
	var sent sync.WaitGroup
	t.Cleanup(sent.Wait)
	links := chain(0)
	held := hold(links)
	probe, answered := w.sendObserved(t, &sent, "alice", aw.method, target, body)
	for tx := range aw.assets {
		if tx > 0 {
			seal := awaitAssetSeal(t, seals, answered)
			if sealed := seal.key.AssetID(); !slices.Contains(assets, sealed) {
				assets = append(assets, sealed)
				slices.SortFunc(assets, uuid.UUID.Compare)
			}
			links = chain(tx)
			held = hold(links)
			seal.resume(nil)
		}
		for n, link := range links {
			pid := requestBlocked(t, w.pool, probe, held[n].Conn().PgConn().PID(), link.table)
			if written := requestWrittenTables(t, w.pool, pid); len(written) != 0 {
				t.Fatalf("%s's transaction %d has written %q when it waits for %s", aw.op, tx, written, link.table)
			}
			for _, earlier := range links[:n] {
				if lock := requestRowLock(t, w.pool, w.pool, probe, earlier.table+" WHERE id = $1", earlier.id); lock != earlier.lock {
					t.Fatalf("%s's transaction %d holds %s %s when it waits for %s, not %s", aw.op, tx, earlier.table, lock, link.table, earlier.lock)
				}
			}
			requestRelease(t, held[n])
		}
	}
	a := receiveWithin(t, answered, 10*time.Second, "the answer to "+aw.op)
	if a.err != nil {
		t.Fatal(a.err)
	}
	w.contract.CheckResponse(t, a.res.Request, a.res)
	if a.res.StatusCode != aw.want {
		t.Errorf("%s = %d %s, want %d", aw.op, a.res.StatusCode, a.body, aw.want)
	}
}

// An asset write locks its caller's row first so as to judge his credential
// again under it. bob asks to upload a file while his password is being
// reset: his session is live when the request is let in, and the write waits
// for his row, which the reset holds. Once the reset has committed, the
// session revoked with it, the write is refused 401 and prepares nothing.
func TestAPreparationWaitingForAPasswordResetIsRefused(t *testing.T) {
	t.Parallel()
	w := newObservedIssueWorld(t)
	before := fileAssetRows(t, w)
	g, tx := newGate(), requestTx(w.pool)
	finish := requestBackground(t, func() error {
		return resetPassword(t.Context(), w.pool, tx, gatedPasswords{identitypg.New(w.pool), g}, "bob@example.com")
	}, func() { requestOpen(g) })
	receiveWithin(t, g.held, 5*time.Second, "the reset, holding bob's row")

	req := newRequest(t, http.MethodPost, w.base+"/api/v0/assets", w.tokens["bob"],
		[]byte(assetPrepareBody("USER_AVATAR", `{"kind":"user"}`, "bob.png", "image/png", 3)))
	probe := w.observe(req)
	answered := sendInBackground(req)
	requestBlocked(t, w.pool, probe, requestPID(t, tx), "users")
	requestOpen(g)
	finish()

	a := receiveWithin(t, answered, 5*time.Second, "the answer to the preparation")
	if a.err != nil {
		t.Fatal(a.err)
	}
	w.contract.CheckResponse(t, req, a.res)
	if after := fileAssetRows(t, w); a.res.StatusCode != http.StatusUnauthorized || after != before {
		t.Errorf("the preparation after the reset = %d %s; want 401, file_assets as it was", a.res.StatusCode, a.body)
	}
}
