package riveradapter

import (
	"context"
	"encoding/json"
	"errors"
	"reflect"
	"testing"
	"uuid"

	"github.com/riverqueue/river"

	"github.com/open-nerve/NerveProject/server/internal/modules/webhook/app"
)

// drainInserts is an Inserter that answers InsertManyTx with itself; a drain is never inserted alone.
type drainInserts func(context.Context, []river.InsertManyParams) error

func (f drainInserts) InsertTx(context.Context, river.JobArgs, *river.InsertOpts) error {
	return errors.New("a drain inserted alone")
}

func (f drainInserts) InsertManyTx(ctx context.Context, params []river.InsertManyParams) error {
	return f(ctx, params)
}

// A chain's job is one webhook.drain (M8 P2d spec §2.6, R2, R12) carrying the webhook's id, its workspace's and the
// chain's token, which River stores as JSON and reads back as they were. Its args put it in the webhook queue, which the
// registration checks the config gives, at River's default priority and attempts (25: a job that errs that often is
// discarded and the lease brings its chain back): no insert option of its own. The chains are enqueued at once, with
// one InsertManyTx in the caller's context (the transaction that opened them), a job each, in their order, and none
// for none, which River's batch insert would refuse; the insert's failure is the enqueueing's.
func TestAChainsDrainIsOneJobInsertedWithTheOthers(t *testing.T) {
	ctx := t.Context()
	chains := []app.Chain{
		{WebhookID: uuid.NewV7(), WorkspaceID: uuid.NewV7(), ChainID: uuid.NewV7()},
		{WebhookID: uuid.NewV7(), WorkspaceID: uuid.NewV7(), ChainID: uuid.NewV7()},
	}
	failure := errors.New("insert failed")
	calls := 0
	drains := NewDrains(drainInserts(func(got context.Context, params []river.InsertManyParams) error {
		calls++
		if got != ctx || len(params) != len(chains) {
			t.Fatalf("context replaced or %d jobs for %d chains", len(params), len(chains))
		}
		for n, p := range params {
			if p.Args.Kind() != "webhook.drain" || p.InsertOpts != nil {
				t.Fatalf("job %d: %s with %+v; want webhook.drain with no options of its own", n, p.Args.Kind(), p.InsertOpts)
			}
			if own := p.Args.(river.JobArgsWithInsertOpts).InsertOpts(); !reflect.DeepEqual(own, river.InsertOpts{Queue: "webhook"}) {
				t.Fatalf("job %d's args' own opts=%+v; want the webhook queue alone", n, own)
			}
			raw, err := json.Marshal(p.Args)
			if err != nil {
				t.Fatal(err)
			}
			var payload map[string]any
			if err := json.Unmarshal(raw, &payload); err != nil {
				t.Fatal(err)
			}
			c := chains[n]
			want := map[string]any{"webhook_id": c.WebhookID.String(), "workspace_id": c.WorkspaceID.String(), "chain_id": c.ChainID.String()}
			if !reflect.DeepEqual(payload, want) {
				t.Fatalf("job %d payload=%v; want %v", n, payload, want)
			}
			var back DrainArgs
			if err := json.Unmarshal(raw, &back); err != nil || !reflect.DeepEqual(back, p.Args) {
				t.Fatalf("job %d read back as %+v, %v; want %+v", n, back, err, p.Args)
			}
		}
		return failure
	}))
	if err := drains.Enqueue(ctx, chains); !errors.Is(err, failure) || calls != 1 {
		t.Fatalf("Enqueue=%v calls=%d; want the inserter's failure once", err, calls)
	}
	for _, none := range [][]app.Chain{nil, {}} {
		if err := drains.Enqueue(ctx, none); err != nil || calls != 1 {
			t.Fatalf("Enqueue of none = %v after %d calls; want no insert", err, calls)
		}
	}
}
