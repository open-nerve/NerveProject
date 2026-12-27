// Package riveradapter adapts the planning module's jobs to River.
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
	InsertTx(context.Context, river.JobArgs, *river.InsertOpts) error
	// InsertManyTx inserts the jobs at once, each with its own options.
	InsertManyTx(context.Context, []river.InsertManyParams) error
}
