package postgresadapter

import (
	"context"
	"errors"
	"fmt"
	"math"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5/pgconn"

	"github.com/open-nerve/NerveProject/server/internal/modules/audit/adapter/postgres/gen"
	"github.com/open-nerve/NerveProject/server/internal/modules/audit/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/audit/domain"
)

// InsertCalls stores calls in one statement (calls.sql, app.CallStore): an
// array per column, one element per call. A session's call goes with the
// zero token id and a call without an address with the empty text, both
// NULL in the row; an address becomes text only when it IsValid, as the
// zero netip.Addr's String is "invalid IP", which inet refuses, failing the
// whole batch (re-109 o3). The domain trimmed each call to the table's
// checks (M8 P3a spec R4), so a violation is a bug, an error, whose text
// the writer's WARN tells (reason). A call whose id is there already is
// passed over (re-109 m5).
func (s *Store) InsertCalls(ctx context.Context, calls []domain.Call) error {
	n := len(calls)
	p := gen.InsertCallsParams{Ids: make([]uuid.UUID, n), ActorIds: make([]uuid.UUID, n), CredentialKinds: make([]string, n),
		ApiTokenIds: make([]uuid.UUID, n), Methods: make([]string, n), Routes: make([]string, n), Paths: make([]string, n),
		Statuses: make([]int32, n), Durations: make([]int32, n), Ips: make([]string, n), UserAgents: make([]string, n),
		RequestIds: make([]string, n), CreatedAts: make([]time.Time, n)}
	for i, c := range calls {
		p.Ids[i], p.ActorIds[i], p.CredentialKinds[i], p.ApiTokenIds[i] = c.ID, c.ActorID, string(c.Kind), c.APITokenID
		p.Methods[i], p.Routes[i], p.Paths[i] = c.Method, c.Route, c.Path
		p.Statuses[i], p.Durations[i] = int32(c.Status), int32(c.DurationMS)
		if c.IP.IsValid() {
			p.Ips[i] = c.IP.String()
		}
		p.UserAgents[i], p.RequestIds[i], p.CreatedAts[i] = c.UserAgent, c.RequestID, c.CreatedAt
	}
	if err := s.q.InsertCalls(ctx, p); err != nil {
		return fmt.Errorf("insert %d api calls: %w", n, reason(err))
	}
	return nil
}

// reason is err as a log line may tell it (app.CallStore): the database's
// error by its message and SQLSTATE alone, never its detail, as a CHECK
// violation's detail holds the whole row it failed on (M8 P3a whole-branch
// review, minor 1); any other error as it is.
func reason(err error) error {
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) {
		return fmt.Errorf("%s (SQLSTATE %s)", pgErr.Message, pgErr.Code)
	}
	return err
}

// ListCalls reads up to limit of the actor's calls, by the token alone when
// tokenID is not nil, newest first and then by id descending, after the
// call of after when it is not nil (calls.sql, app.CallLog); never nil. The
// token's page is a statement of its own, which the partial index of the
// tokens' calls serves (M8 P3a spec R7).
func (s *Store) ListCalls(ctx context.Context, actorID uuid.UUID, tokenID *uuid.UUID, after *app.CallCursor, limit int) ([]domain.Call, error) {
	var at *time.Time
	var id *uuid.UUID
	if after != nil {
		at, id = &after.CreatedAt, &after.ID
	}
	var rows []gen.ApiActivityLog
	var err error
	if tokenID != nil {
		rows, err = s.q.ListTokenCalls(ctx, gen.ListTokenCallsParams{ActorID: actorID, ApiTokenID: *tokenID, CursorCreatedAt: at, CursorID: id,
			RowLimit: int32(limit)}) // at most a page and one
	} else {
		rows, err = s.q.ListCalls(ctx, gen.ListCallsParams{ActorID: actorID, CursorCreatedAt: at, CursorID: id, RowLimit: int32(limit)})
	}
	if err != nil {
		return nil, fmt.Errorf("list the api calls of %s: %w", actorID, err)
	}
	out := make([]domain.Call, 0, len(rows))
	for _, r := range rows {
		c := domain.Call{ID: r.ID, ActorID: r.ActorID, Kind: domain.CredentialKind(r.CredentialKind), Method: r.Method, Route: r.Route,
			Path: r.Path, Status: int(r.Status), DurationMS: int(r.DurationMs), UserAgent: r.UserAgent, RequestID: r.RequestID,
			CreatedAt: r.CreatedAt}
		if r.ApiTokenID != nil {
			c.APITokenID = *r.ApiTokenID
		}
		if r.Ip != nil {
			c.IP = *r.Ip
		}
		out = append(out, c)
	}
	return out, nil
}

// ExpireLogs shares the cleanup budget across all audit tables.
// Each table uses a bounded DELETE and skips rows held elsewhere.
func (s *Store) ExpireLogs(ctx context.Context, before time.Time, batch int) (int, error) {
	if batch < 1 || batch > math.MaxInt32 {
		return 0, fmt.Errorf("expire the api calls: the batch must be from 1 to 2147483647, got %d", batch)
	}
	n, err := s.q.ExpireLogs(ctx, gen.ExpireLogsParams{Before: before, Batch: int32(batch)})
	if err != nil {
		return 0, fmt.Errorf("expire the api calls before %s: %w", before.Format(time.RFC3339Nano), err)
	}
	if n >= int64(batch) {
		return int(n), nil
	}
	events, err := s.q.ExpireDelegationEvents(ctx, gen.ExpireDelegationEventsParams{BeforeTime: before, Batch: int32(batch) - int32(n)})
	n += events
	if err != nil || n >= int64(batch) {
		return int(n), err
	}
	calls, err := s.q.ExpireMCPCalls(ctx, gen.ExpireMCPCallsParams{BeforeTime: before, Batch: int32(batch) - int32(n)})
	n += calls
	if err != nil || n >= int64(batch) {
		return int(n), err
	}
	receipts, err := s.q.ExpireOperationEvents(ctx, gen.ExpireOperationEventsParams{BeforeTime: before, Batch: int32(batch) - int32(n)})
	return int(n + receipts), err
}
