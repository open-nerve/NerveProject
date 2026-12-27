// Package riveradapter adapts the webhook module's jobs to River.
package riveradapter

import (
	"context"

	"github.com/riverqueue/river"
)

// Inserter inserts in the transaction already carried by ctx. Bootstrap
// supplies the bridge to the platform's transaction and jobs client.
type Inserter interface {
	// Enqueues says, while the app is put together, that jobs of args' kind
	// will be inserted: an app that works none does not start.
	Enqueues(args river.JobArgs)
	// InsertManyTx inserts the jobs at once, each with its own options: the
	// drains of the chains a write, a test delivery or a relink started, in
	// its transaction (M8 P2d spec §2.6, §2.8).
	InsertManyTx(context.Context, []river.InsertManyParams) error
}
