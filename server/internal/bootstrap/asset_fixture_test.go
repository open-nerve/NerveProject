package bootstrap

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"image"
	"image/color"
	"image/png"
	"io"
	"log/slog"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/open-nerve/NerveProject/server/configs"
	assetgen "github.com/open-nerve/NerveProject/server/internal/modules/asset/adapter/http/gen"
	"github.com/open-nerve/NerveProject/server/internal/modules/asset/adapter/local"
	assetdomain "github.com/open-nerve/NerveProject/server/internal/modules/asset/domain"
	"github.com/open-nerve/NerveProject/server/internal/modules/identity"
	"github.com/open-nerve/NerveProject/server/internal/modules/webhook"
	"github.com/open-nerve/NerveProject/server/internal/platform/config"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver/apitest"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
	"github.com/open-nerve/NerveProject/server/migrations"
)

// Keep network and file budgets exactly as shipped; only isolate the address,
// filesystem and database, and retain the existing cheap business test setup.
func defaultAssetConfig(t *testing.T, dbURL string) config.Config {
	t.Helper()
	defaults, err := config.Load(config.Sources{Embedded: configs.FS(), Environ: []string{"NERVE_ENV=test", "NERVE_DATABASE__URL=" + dbURL}})
	if err != nil {
		t.Fatal(err)
	}
	cfg := testConfig(t, dbURL, false)
	defaults.Server.Addr, defaults.Server.AddrFile = cfg.Server.Addr, cfg.Server.AddrFile
	defaults.Files.Local.Root = cfg.Files.Local.Root
	cfg.Server, cfg.Files = defaults.Server, defaults.Files
	return cfg
}

func testFilesConfig(t *testing.T) config.FilesConfig {
	t.Helper()
	return config.FilesConfig{
		UploadTTL: 15 * time.Minute, OperationTimeout: 10 * time.Second, CleanupInterval: time.Hour, CleanupBatch: 100, CleanupBudget: 10 * time.Second,
		Driver: "local", Local: config.LocalFilesConfig{Root: t.TempDir()}, UploadRate: roomy, ReadRate: roomy,
		TransferConfig: config.TransferConfig{SizeLimit: 5 << 20, MinTransferBytesPerSecond: 128 << 10, TransferGrace: 15 * time.Second,
			TransferIdleTimeout: 30 * time.Second, MaxTransferDuration: 15 * time.Minute, MaxConcurrentUploads: 16, MaxConcurrentReads: 64},
	}
}

// Raw transport and storage-layer tests use this second handle with their
// own PEM/config and real local ports; business stories use the asset API.
func assetClientStore(t *testing.T, cfg config.Config) *local.Store {
	t.Helper()
	pem, err := readSigningKey(cfg.Auth.JWT.PrivateKeyFile)
	if err != nil {
		t.Fatal(err)
	}
	keys, err := identity.LoadKeys(pem, slog.New(slog.DiscardHandler))
	if err != nil {
		t.Fatal(err)
	}
	up, read, err := assetMACs(keys)
	if err != nil {
		t.Fatal(err)
	}
	store, err := local.New(local.Config{Root: cfg.Files.Local.Root, SizeLimit: cfg.Files.SizeLimit}, local.Deps{UploadMAC: up, ReadMAC: read, RuntimeNow: time.Now})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		if err := store.Close(); err != nil {
			t.Error(err)
		}
	})
	return store
}

func assetKey(t *testing.T, kind byte) assetdomain.ObjectKey {
	t.Helper()
	key, err := assetdomain.NewObjectKey(kind, uuid.New(), uuid.New())
	if err != nil {
		t.Fatal(err)
	}
	return key
}

func assetRequest(t *testing.T, base string, signed assetdomain.SignedRequest, body string, status int) string {
	t.Helper()
	req, err := http.NewRequest(signed.Method, base+signed.URL, strings.NewReader(body))
	if err != nil {
		t.Fatal(err)
	}
	for key, value := range signed.Headers {
		req.Header.Set(key, value)
	}
	resp, err := client.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = resp.Body.Close() }()
	data, err := io.ReadAll(resp.Body)
	if err != nil || resp.StatusCode != status {
		t.Fatalf("%s transfer status=%d body=%q err=%v; want %d", signed.Method, resp.StatusCode, data, err, status)
	}
	return string(data)
}

func prepareAssetHTTP(t *testing.T, w issueWorld, actor, purpose, scope, name, contentType string, size int) preparedAssetAnswer {
	t.Helper()
	var got preparedAssetAnswer
	decodeAnswer(t, assetAPICall(t, w, actor, "POST", "/api/v0/assets", assetPrepareBody(purpose, scope, name, contentType, int64(size)), 201), &got)
	return got
}

func putAssetHTTP(t *testing.T, w issueWorld, prepared preparedAssetAnswer, data []byte, status int) {
	t.Helper()
	assetRequest(t, w.base, prepared.uploadRequest(), string(data), status)
}

func readAssetHTTP(t *testing.T, w issueWorld, actor string, id uuid.UUID) (*http.Response, []byte) {
	t.Helper()
	var content struct {
		URL string `json:"url"`
	}
	decodeAnswer(t, assetAPICall(t, w, actor, "GET", "/api/v0/assets/"+id.String()+"/content", "", 200), &content)
	base, err := url.Parse(w.base)
	if err != nil {
		t.Fatal(err)
	}
	address, err := base.Parse(content.URL)
	if err != nil {
		t.Fatal(err)
	}
	res, data := send(t, newRequest(t, "GET", address.String(), "", nil))
	if res.StatusCode != 200 {
		t.Fatalf("signed GET = %d %s", res.StatusCode, data)
	}
	return res, data
}

func completeAssetPath(id uuid.UUID) string { return "/api/v0/assets/" + id.String() + "/complete" }

func assetTestPNG(t *testing.T) []byte {
	t.Helper()
	var out bytes.Buffer
	im := image.NewNRGBA(image.Rect(0, 0, 2, 3))
	im.SetNRGBA(1, 2, color.NRGBA{R: 30, G: 50, B: 70, A: 255})
	if err := png.Encode(&out, im); err != nil {
		t.Fatal(err)
	}
	return out.Bytes()
}

// Explicit storage fixture until the asset API story lands in T10.
func seedIssueAsset(t *testing.T, pool *pgxpool.Pool, item, user uuid.UUID) assetdomain.Asset {
	t.Helper()
	p := assetdomain.Placement{UserID: user, IssueID: item, Scope: assetdomain.Scope{Kind: assetdomain.ScopeIssue, ID: item}}
	if err := pool.QueryRow(t.Context(), "SELECT workspace_id,project_id FROM issues WHERE id=$1", item).Scan(&p.WorkspaceID, &p.ProjectID); err != nil {
		t.Fatal(err)
	}
	return assetRowAtPlacement(t, pool, p, assetdomain.IssueAttachment)
}

func preparationsHTTP(t *testing.T, w issueWorld, who string, id uuid.UUID, query string) preparationPageHTTP {
	t.Helper()
	raw := assetAPICall(t, w, who, "GET", preparationsPath(id)+query, "", 200)
	listKeys(t, []byte(raw), "data", "next_cursor")
	var page preparationPageHTTP
	decodeAnswer(t, raw, &page)
	if page.Data == nil {
		t.Fatal("empty preparation list must be []")
	}
	return page
}

func uploadedAssetHTTP(t *testing.T, w issueWorld, actor, purpose, scope, name, contentType string, data []byte) preparedAssetAnswer {
	t.Helper()
	return uploadedAssetHTTPAt(t, w, w.base, 204, actor, purpose, scope, name, contentType, data)
}

func duplicateAssetPath(id uuid.UUID) string { return "/api/v0/assets/" + id.String() + "/duplicate" }

func assetScopeBody(kind string, id uuid.UUID) string {
	return fmt.Sprintf(`{"kind":%q,"id":%q}`, kind, id)
}

func providedImageReferences(pool *pgxpool.Pool) imageReferrers {
	return provide(pool, webhook.Scheduling{}).imageReferrers()
}

type preparedAssetAnswer struct {
	Asset struct {
		ID      uuid.UUID `json:"id"`
		Purpose string    `json:"purpose"`
		Scope   struct {
			Kind string     `json:"kind"`
			ID   *uuid.UUID `json:"id"`
		} `json:"scope"`
		Name        string    `json:"name"`
		Size        int64     `json:"size"`
		ContentType string    `json:"content_type"`
		State       string    `json:"state"`
		IsBound     bool      `json:"is_bound"`
		CreatedAt   time.Time `json:"created_at"`
		UpdatedAt   time.Time `json:"updated_at"`
		Width       *int      `json:"width"`
		Height      *int      `json:"height"`
	} `json:"asset"`
	Upload struct {
		Method    string                  `json:"method"`
		URL       string                  `json:"url"`
		Headers   []assetgen.UploadHeader `json:"headers"`
		ExpiresAt time.Time               `json:"expires_at"`
	} `json:"upload"`
}

func (p preparedAssetAnswer) uploadRequest() assetdomain.SignedRequest {
	headers := make(map[string]string, len(p.Upload.Headers))
	for _, header := range p.Upload.Headers {
		headers[header.Name] = header.Value
	}
	return assetdomain.SignedRequest{Method: p.Upload.Method, URL: p.Upload.URL, Headers: headers, ExpiresAt: p.Upload.ExpiresAt}
}

func assetPrepareBody(purpose, scope, name, contentType string, size int64) string {
	return fmt.Sprintf(`{"purpose":%q,"scope":%s,"name":%q,"size":%d,"content_type":%q}`, purpose, scope, name, size, contentType)
}

func assetAPICall(t *testing.T, w issueWorld, actor, method, path, body string, status int) string {
	t.Helper()
	req := newRequest(t, method, w.base+path, w.tokens[actor], []byte(body))
	res, data := send(t, req)
	if res.StatusCode != status {
		t.Fatalf("%s %s = %d %s, want %d", method, path, res.StatusCode, data, status)
	}
	if res.Header.Get("Cache-Control") != "no-store" {
		t.Fatal("asset API response is cacheable")
	}
	assertAssetSecurityHeaders(t, res)
	w.contract.CheckResponse(t, req, res)
	return string(data)
}

func attachmentActivityCount(t *testing.T, w issueWorld, item uuid.UUID) int {
	t.Helper()
	var count int
	if err := w.pool.QueryRow(t.Context(), "SELECT count(*) FROM issue_activities WHERE issue_id=$1 AND field='attachment'", item).Scan(&count); err != nil {
		t.Fatal(err)
	}
	return count
}

func attachmentListRead(t *testing.T, w issueWorld, who, path string, status int) attachmentListPage {
	t.Helper()
	req := newRequest(t, "GET", w.base+path, w.tokens[who], nil)
	res, body := send(t, req)
	if res.StatusCode != status {
		t.Fatalf("attachment list status=%d want=%d body=%s", res.StatusCode, status, body)
	}
	w.contract.CheckResponse(t, req, res)
	var page attachmentListPage
	if status == 200 {
		if err := json.Unmarshal(body, &page); err != nil {
			t.Fatal(err)
		}
		var raw struct {
			Data []map[string]any `json:"data"`
		}
		if err := json.Unmarshal(body, &raw); err != nil {
			t.Fatal(err)
		}
		for _, row := range raw.Data {
			if len(row) != 6 {
				t.Fatalf("metadata exposed unexpected fields: %v", row)
			}
		}
	}
	return page
}

func attachmentScope(kind string, id uuid.UUID) string {
	return fmt.Sprintf(`{"kind":%q,"id":%q}`, kind, id)
}

type attachmentSnapshotTrace struct {
	gate     *gate
	pauseSQL string
	mu       sync.Mutex
	queries  []string
	err      error
	pid      uint32
	multiple bool
}

func (p *attachmentSnapshotTrace) TraceQueryStart(ctx context.Context, c *pgx.Conn, d pgx.TraceQueryStartData) context.Context {
	if httpserver.RequestID(ctx) != "attachment-snapshot-reader" {
		return ctx
	}
	p.mu.Lock()
	p.queries = append(p.queries, d.SQL)
	// Authentication can borrow a different connection before BEGIN. Track
	// only the read transaction, from its BEGIN through COMMIT/ROLLBACK.
	if strings.HasPrefix(strings.ToLower(d.SQL), "begin ") {
		p.pid = c.PgConn().PID()
	}
	if p.pid != 0 && p.pid != c.PgConn().PID() {
		p.multiple = true
	}
	p.mu.Unlock()
	pauseSQL := p.pauseSQL
	if pauseSQL == "" {
		pauseSQL = "ListAttachments"
	}
	if strings.HasPrefix(d.SQL, "-- name: "+pauseSQL+" :many") {
		err := p.gate.wait(ctx)
		p.mu.Lock()
		p.err = err
		p.mu.Unlock()
	}
	return ctx
}

func (*attachmentSnapshotTrace) TraceQueryEnd(context.Context, *pgx.Conn, pgx.TraceQueryEndData) {}

func attachmentSnapshotWorld(t *testing.T, trace *attachmentSnapshotTrace) issueWorld {
	t.Helper()
	dbURL := pgtest.NewDatabase(t)
	pool := openPool(t, dbURL)
	cfg := testConfig(t, dbURL, false)
	factory := func(ctx context.Context, c config.DatabaseConfig) (*pgxpool.Pool, error) {
		source, err := postgres.NewPool(ctx, c)
		if err != nil {
			return nil, err
		}
		pc := source.Config()
		source.Close()
		pc.ConnConfig.Tracer = trace
		return pgxpool.NewWithConfig(ctx, pc)
	}
	a, err := newAppWith(t.Context(), cfg, slog.New(slog.DiscardHandler), migrations.FS(), testWebUI, appFactories{pool: factory, assets: newAssets})
	if err != nil {
		t.Fatal(err)
	}
	closeAtEnd(t, a)
	return prepareIssueWorld(t, issueWorld{base: runBuiltApp(t, a), pool: pool, contract: apitest.Load(t), tokens: map[string]string{}, ids: map[string]uuid.UUID{}})
}

func commentAssetsBody(t *testing.T, html string, ids ...uuid.UUID) string {
	t.Helper()
	body, err := json.Marshal(struct {
		HTML string      `json:"comment_html"`
		IDs  []uuid.UUID `json:"attachment_ids,omitempty"`
	}{html, ids})
	if err != nil {
		t.Fatal(err)
	}
	return string(body)
}

func draftAsset(t *testing.T, w issueWorld, draft uuid.UUID, image bool) preparedAssetAnswer {
	t.Helper()
	purpose, name, mime, data := "DRAFT_ISSUE_ATTACHMENT", "file.txt", "text/plain", []byte("draft bytes")
	if image {
		purpose, name, mime, data = "DRAFT_ISSUE_DESCRIPTION", "image.png", "image/png", assetTestPNG(t)
	}
	return uploadedAssetHTTP(t, w, "alice", purpose, attachmentScope("draft", draft), name, mime, data)
}

func draftPayloadBody(t *testing.T, payload map[string]any) string {
	t.Helper()
	raw, err := json.Marshal(map[string]any{"payload": payload})
	if err != nil {
		t.Fatal(err)
	}
	return string(raw)
}

func draftAssetSnapshot(t *testing.T, w issueWorld) map[string]string {
	t.Helper()
	out := publishSnapshot(t, w)
	var rows string
	if err := w.pool.QueryRow(t.Context(), "SELECT coalesce(jsonb_agg(to_jsonb(r) ORDER BY id),'[]'::jsonb)::text FROM file_assets r").Scan(&rows); err != nil {
		t.Fatal(err)
	}
	out["file_assets"] = rows
	return out
}

func issueImageHTML(ids ...uuid.UUID) string {
	html := "<p>Body</p>"
	for _, id := range ids {
		html += fmt.Sprintf(`<image-component src="%s"></image-component>`, id)
	}
	return html
}

func saveIssueImage(t *testing.T, w issueWorld, who string, item uuid.UUID, html string, status int) string {
	t.Helper()
	return w.send(t, who, "PATCH", "/api/v0/issues/"+item.String(), fmt.Sprintf(`{"description_html":%q}`, html), status)
}

func contentAssetState(t *testing.T, w issueWorld) map[string]string {
	t.Helper()
	out := allItemRows(t, w)
	var projects string
	if err := w.pool.QueryRow(t.Context(), "SELECT coalesce(jsonb_agg(to_jsonb(r) ORDER BY id),'[]'::jsonb)::text FROM projects r").Scan(&projects); err != nil {
		t.Fatal(err)
	}
	out["projects"] = projects
	return out
}

func profileImageSnapshot(t *testing.T, w issueWorld) string {
	t.Helper()
	var data string
	if err := w.pool.QueryRow(t.Context(), `SELECT jsonb_build_object(
 'user',(SELECT to_jsonb(u) FROM users u WHERE id=$1),
 'assets',(SELECT jsonb_agg(to_jsonb(a) ORDER BY id) FROM file_assets a))::text`, w.ids["alice"]).Scan(&data); err != nil {
		t.Fatal(err)
	}
	return data
}

type profileSigningFault struct {
	assetStore
	fail atomic.Bool
}

func (s *profileSigningFault) SignRead(ctx context.Context, grant assetdomain.ReadGrant) (assetdomain.SignedRequest, error) {
	if s.fail.Load() {
		return assetdomain.SignedRequest{}, errors.New("injected profile signing failure")
	}
	return s.assetStore.SignRead(ctx, grant)
}

func checkImageReply(t *testing.T, w issueWorld, body, field string, id uuid.UUID, data []byte) {
	t.Helper()
	var reply map[string]json.RawMessage
	decodeAnswer(t, body, &reply)
	var gotID uuid.UUID
	if err := json.Unmarshal(reply[field+"_asset_id"], &gotID); err != nil || gotID != id {
		t.Fatalf("wrong %s reference in %s: %v", field, body, err)
	}
	checkSignedImageReply(t, w, body, field, data)
}

func (w issueWorld) webPath() string { return "/api/v0/projects/" + w.web.String() }

// signedReads is every such read, each showing one of f's files, sent as by.
func (w issueWorld) signedReads(f signedFiles, by string) []signedRead {
	return []signedRead{
		{"getMe", by, "/api/v0/me"},
		{"listWorkspaces", by, "/api/v0/workspaces"},
		{"getWorkspace", by, acmePath},
		{"listWorkspaceMembers", by, acmePath + "/members"},
		{"listProjects", by, acmePath + "/projects"},
		{"getProject", by, w.webPath()},
		{"resolveAssetContent", by, "/api/v0/assets/" + f.attachment.String() + "/content"},
		{"getWorkspaceInvitation", "", f.invitationPath() + "?token=" + url.QueryEscape(f.link.token)},
	}
}
