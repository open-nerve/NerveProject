package postgresadapter_test

import (
	"context"
	"errors"
	"strings"
	"sync"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5/pgxpool"

	repository "github.com/open-nerve/NerveProject/server/internal/modules/mcp/adapter/postgres"
	"github.com/open-nerve/NerveProject/server/internal/modules/mcp/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/mcp/domain"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
)

var at = time.Date(2027, 1, 2, 3, 4, 5, 0, time.UTC)

func digest(c string) string { return strings.Repeat(c, 64) }
func intent() app.OperationRecord {
	return app.OperationRecord{ID: uuid.NewV7(), Binding: domain.Binding{User: uuid.NewV7(), Workspace: uuid.NewV7(), Grant: uuid.NewV7(), Connection: uuid.NewV7(), Client: "trusted", Issuer: "https://nerve.example", Resource: "https://nerve.example/api/mcp", Version: 1},
		Tool: "create_issue", KeyDigest: digest("a"), ArgsDigest: digest("b"), PlanDigest: digest("c"), Status: "prepared", Plan: []byte("ciphertext"), Summary: "one issue", CreatedAt: at, ExpiresAt: at.Add(10 * time.Minute), StepCount: 1}
}

type fixture struct {
	pool *pgxpool.Pool
	tx   *postgres.TxManager
	s    *repository.Store
}

func setup(t *testing.T) fixture {
	t.Helper()
	p, err := pgxpool.New(t.Context(), pgtest.NewDatabase(t))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(p.Close)
	tx := postgres.NewTxManager(p, 2*time.Second)
	return fixture{p, tx, repository.New(p, tx)}
}
func (f fixture) count(t *testing.T, query string, want int) {
	t.Helper()
	var n int
	if err := f.pool.QueryRow(pgtest.Soon(t), query).Scan(&n); err != nil || n != want {
		t.Fatalf("count %d, expected %d: %v", n, want, err)
	}
}
func TestMCPConcurrentIntent(t *testing.T) {
	t.Parallel()
	f := setup(t)
	ctx := t.Context()
	op := intent()
	var wg sync.WaitGroup
	start := make(chan struct{})
	created, claims := make(chan uuid.UUID, 12), make(chan uuid.UUID, 12)
	for range 12 {
		wg.Go(func() {
			<-start
			local := op
			local.ID = uuid.NewV7()
			other := repository.New(f.pool, f.tx)
			rec, fresh, err := other.Create(ctx, local)
			if err != nil {
				t.Errorf("create: %v", err)
				return
			}
			if fresh {
				created <- rec.ID
			}
			got, err := other.Claim(ctx, op.Binding, rec.ID, at, at.Add(time.Minute))
			if err == nil {
				claims <- got.ID
			} else if !errors.Is(err, app.ErrOperationState) && !errors.Is(err, app.ErrOperationLease) {
				t.Errorf("claim: %v", err)
			}
		})
	}
	close(start)
	wg.Wait()
	if len(created) != 1 || len(claims) != 1 || <-created != <-claims {
		t.Fatal("more than one intent or lease")
	}
	f.count(t, "SELECT count(*) FROM mcp_operations", 1)
	f.count(t, "SELECT count(*) FROM mcp_operation_steps", 1)
	got, err := f.s.Find(ctx, op.Binding, op.Tool, op.KeyDigest, at)
	if err != nil || got.Status != "pending" || got.LeaseEpoch != 1 {
		t.Fatal("lost original lease")
	}
	op.ArgsDigest = digest("d")
	if _, _, err := f.s.Create(ctx, op); !errors.Is(err, app.ErrOperationConflict) {
		t.Fatal("reused key for another intent")
	}
	for _, field := range []string{"user", "workspace", "connection", "grant", "client", "version", "resource", "issuer"} {
		b := op.Binding
		switch field {
		case "user":
			b.User = uuid.NewV7()
		case "workspace":
			b.Workspace = uuid.NewV7()
		case "connection":
			b.Connection = uuid.NewV7()
		case "grant":
			b.Grant = uuid.NewV7()
		case "client":
			b.Client += "x"
		case "version":
			b.Version++
		case "resource":
			b.Resource += "x"
		case "issuer":
			b.Issuer += "x"
		}
		if _, err := f.s.Get(ctx, b, got.ID, at); !errors.Is(err, app.ErrOperationNotFound) {
			t.Errorf("reference escaped %s", field)
		}
		if _, err := f.s.Find(ctx, b, op.Tool, op.KeyDigest, at); !errors.Is(err, app.ErrOperationNotFound) {
			t.Errorf("key escaped %s", field)
		}
	}
	if _, err := f.s.Owned(ctx, uuid.NewV7(), got.ID, false); !errors.Is(err, app.ErrOperationNotFound) {
		t.Fatal("owner escaped")
	}
}
func TestMCPIntentRollback(t *testing.T) {
	t.Parallel()
	f := setup(t)
	op := intent()
	ctx := t.Context()
	abort := errors.New("rollback")
	err := f.tx.WithinTx(ctx, func(ctx context.Context) error {
		if _, ok, err := f.s.Create(ctx, op); err != nil || !ok {
			t.Fatalf("create: %v", err)
		}
		return abort
	})
	if !errors.Is(err, abort) {
		t.Fatal("rollback was swallowed")
	}
	f.count(t, "SELECT count(*) FROM mcp_operations", 0)
	f.count(t, "SELECT count(*) FROM mcp_operation_keys", 0)
	f.count(t, "SELECT count(*) FROM mcp_operation_steps", 0)
	if _, ok, err := f.s.Create(ctx, op); err != nil || !ok {
		t.Fatal("rolled-back intent blocked retry")
	}
}
