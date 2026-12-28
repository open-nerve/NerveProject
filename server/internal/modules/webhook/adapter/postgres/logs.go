package postgresadapter

import (
	"context"
	"encoding/json"
	"fmt"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/adapter/postgres/gen"
	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/app"
)

// InsertLog stores the log row of a request sent, or of a delivery given up,
// which has no headers and says after how many tries, every column as given
// (logs.sql, app.DeliveryStore): the attempt normalized what the receiver
// answered into the columns' checks (M8 P2c spec §2.5), so a violation is
// a bug, an internal error.
func (s *Store) InsertLog(ctx context.Context, l app.DeliveryLog) error {
	var headers []byte
	if l.RequestHeaders != nil {
		var err error
		if headers, err = json.Marshal(l.RequestHeaders); err != nil {
			return fmt.Errorf("log delivery %s: %w", l.DeliveryID, err)
		}
	}
	p := gen.InsertLogParams{ID: l.ID, WebhookID: l.WebhookID, OwnerID: l.OwnerID, DeliveryID: l.DeliveryID, EventID: l.EventID,
		EventType: l.EventType, Attempt: int32(l.Attempt), RequestUrl: l.RequestURL, RequestHeaders: headers, RequestBody: l.RequestBody,
		RequestTruncated: l.RequestTruncated, ResponseBody: l.ResponseBody, DurationMs: int32(l.DurationMS), CreatedAt: l.CreatedAt}
	if l.ResponseStatus != nil {
		status := int32(*l.ResponseStatus)
		p.ResponseStatus = &status
	}
	if l.ErrorKind != "" {
		kind := string(l.ErrorKind)
		p.ErrorKind = &kind
	}
	if l.GivenUpAfter != 0 {
		tries := int32(l.GivenUpAfter)
		p.GivenUpAfter = &tries
	}
	if err := s.queries(ctx).InsertLog(ctx, p); err != nil {
		return fmt.Errorf("log delivery %s: %w", l.DeliveryID, err)
	}
	return nil
}

// ListLogs reads up to limit of the webhook's log rows rendered for owner,
// newest first and then by id descending, after the row of after when it
// is not nil (logs.sql, app.DeliveryLogs); never nil.
func (s *Store) ListLogs(ctx context.Context, webhookID, ownerID uuid.UUID, after *app.LogCursor, limit int) ([]app.DeliveryLog, error) {
	p := gen.ListLogsParams{WebhookID: webhookID, OwnerID: ownerID, RowLimit: int32(limit)} // at most a page and one
	if after != nil {
		p.CursorCreatedAt, p.CursorID = &after.CreatedAt, &after.ID
	}
	rows, err := s.queries(ctx).ListLogs(ctx, p)
	if err != nil {
		return nil, fmt.Errorf("list the logs of webhook %s: %w", webhookID, err)
	}
	out := make([]app.DeliveryLog, 0, len(rows))
	for _, r := range rows {
		l := app.DeliveryLog{ID: r.ID, WebhookID: r.WebhookID, OwnerID: r.OwnerID, DeliveryID: r.DeliveryID, EventID: r.EventID,
			EventType: r.EventType, Attempt: int(r.Attempt), RequestURL: r.RequestUrl, RequestBody: r.RequestBody,
			RequestTruncated: r.RequestTruncated, ResponseBody: r.ResponseBody, DurationMS: int(r.DurationMs), CreatedAt: r.CreatedAt}
		if r.RequestHeaders != nil {
			if err := json.Unmarshal(r.RequestHeaders, &l.RequestHeaders); err != nil {
				return nil, fmt.Errorf("read the headers of log %s: %w", r.ID, err)
			}
		}
		if r.ResponseStatus != nil {
			status := int(*r.ResponseStatus)
			l.ResponseStatus = &status
		}
		if r.ErrorKind != nil {
			l.ErrorKind = app.ErrorKind(*r.ErrorKind)
		}
		if r.GivenUpAfter != nil {
			l.GivenUpAfter = int(*r.GivenUpAfter)
		}
		out = append(out, l)
	}
	return out, nil
}

// ExpireLogs deletes, in one statement committed on the pool whatever the
// caller's transaction, at most batch of the log rows created before
// before, the oldest first, passing over a row another transaction holds,
// and answers how many (logs.sql, M8 P2c spec §2.7): cleanup.expire_logs's
// batch (webhook.ExpiringLogs).
func (s *Store) ExpireLogs(ctx context.Context, before time.Time, batch int) (int, error) {
	limit, err := batchOf(batch)
	if err != nil {
		return 0, fmt.Errorf("expire the webhook logs: %w", err)
	}
	n, err := gen.New(s.pool).ExpireLogs(ctx, gen.ExpireLogsParams{Before: before, Batch: limit})
	if err != nil {
		return 0, fmt.Errorf("expire the webhook logs before %s: %w", before.Format(time.RFC3339Nano), err)
	}
	return int(n), nil
}
