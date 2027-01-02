// Package audit is the call log module (M8 design 3.8, 4.2, 4.3; M8 P3a
// spec): every authenticated write, POST, PUT, PATCH or DELETE, of an
// account's sessions and personal access tokens, the web app's own among
// them, becomes a row: its method, its route and its escaped path without
// the query, its status and duration, the actor, the credential's kind and
// the token's id, the client's address and user agent, and its request id.
// Never a body, never a header but the user agent and X-Request-Id.
//
// The platform's hook, between the rate limit and the body structure
// check, hands it every call that reaches it (Calls, httpserver's
// CallRecorder); which are kept is the module's rule alone: the writes of
// an actor, whatever their status (app.RecordCall, domain.NewCall). They
// wait in a bounded buffer in memory that a goroutine of the module's
// writes every FlushInterval, or at 500 calls, apart from any business
// transaction (Start, Stop); a request's path never reads the database for
// them, nor waits.
//
// It owns the table api_activity_logs (migration 00059): no foreign key,
// no workspace, no soft deletion; a row goes past audit.retention, deleted
// by cleanup.expire_logs (Provided's Logs). Its API
// (api/modules/audit.yaml) lists the caller's own calls a page at a time,
// those of one of the caller's tokens if asked (listApiCalls). It declares
// no action: an account reads its own, which no role decides, as identity.
//
// Delegation events (00074) are stored separately from optional MCP call
// statistics (00075). The MCP writer shares the buffering contract only:
// a separate queue cannot evict REST calls. Neither is a write receipt.
package audit

import (
	"context"
	"log/slog"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5/pgxpool"

	httpadapter "github.com/open-nerve/NerveProject/server/internal/modules/audit/adapter/http"
	postgresadapter "github.com/open-nerve/NerveProject/server/internal/modules/audit/adapter/postgres"
	"github.com/open-nerve/NerveProject/server/internal/modules/audit/app"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver"
)

// FlushInterval is how often the writer writes its buffer when 500 calls
// do not come first: Start's tick, which bootstrap gives it (M8 design
// 3.8, M8 P3a spec R5). A process that crashes loses about this much.
const FlushInterval = time.Second

// Provided are the adapters bootstrap builds before wiring the modules.
type Provided struct {
	// Logs expire the call log: bootstrap's cleanup.expire_logs (M8 P3a
	// spec §2.8, R8).
	Logs  ExpiringLogs
	store *postgresadapter.Store
}

// ExpiringLogs deletes the call log's rows past their retention (M8 design
// 4.3, M8 P3a spec §2.4). Each table uses a statement committed on its
// own, oldest first and skipping locked rows. At most batch rows created
// before the cutoff are removed across all tables.
type ExpiringLogs interface {
	ExpireLogs(ctx context.Context, before time.Time, batch int) (int, error)
}

// Provide builds, over pool, the call log's expiry.
func Provide(pool *pgxpool.Pool) Provided {
	store := postgresadapter.New(pool)
	return Provided{Logs: store, store: store}
}

// Deps are what the module needs (M8 P3a spec §2.7).
type Deps struct {
	// Ports are Provide's.
	Ports Provided
	// Clock is the business clock, the moment a call is stamped with (M8
	// P3a spec R5, R13).
	Clock app.Clock
	// Logger logs the calls dropped and the writer's stop.
	Logger    *slog.Logger
	Retention time.Duration
}

// Module is the audit module.
type Module struct {
	writer   *app.Writer
	mcp      *app.MCPWriter
	recorder httpadapter.Recorder
	list     *app.ListCalls
	history  *app.History
}

// New builds the module from d: the writer over the store, its ticks and
// the minute between its WARNs on the runtime clock; the record of a call
// into it, stamped with a new UUIDv7 and the business clock's moment; and
// the read of the caller's own calls.
func New(d Deps) *Module {
	store := d.Ports.store
	writer := app.NewWriter(store, d.Logger, time.Now)
	return &Module{writer: writer, mcp: app.NewMCPWriter(store, d.Logger, time.Now), recorder: httpadapter.NewRecorder(app.NewRecordCall(writer, d.Clock, uuid.NewV7)),
		list: app.NewListCalls(store), history: app.NewHistory(store, d.Clock, d.Retention)}
}

// Calls is the call log's end of the platform's hook, the API's
// CallRecorder (M8 P3a spec §2.8).
func (m *Module) Calls() httpserver.CallRecorder {
	return m.recorder
}

// Register mounts the module's API on router behind api's per-route
// middlewares.
func (m *Module) Register(router *httpserver.Router, api *httpserver.API) {
	httpadapter.Register(router, api, m.list, m.history)
}

// Start starts the writer, which writes its buffer every every,
// FlushInterval but in tests. Start it at most once, before Stop.
func (m *Module) Start(every time.Duration) {
	m.writer.Start(every)
	m.mcp.Start(every)
}

// Stop writes the calls the buffer holds, within ctx, and ends the writer,
// started or not; it answers no error, what it could not write is dropped
// and counted (app.Writer.Stop). Its place at shutdown is after the HTTP
// server has drained and before River and the pool stop (M8 P3a spec R6).
func (m *Module) Stop(ctx context.Context) {
	m.writer.Stop(ctx)
	m.mcp.Stop(ctx)
}

func (p Provided) RecordDelegation(ctx context.Context, user, connection uuid.UUID, event string, now time.Time) error {
	return p.store.RecordDelegation(ctx, user, connection, event, now, auditRequest(ctx))
}
