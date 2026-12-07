// Package riveradapter adapts the webhook module's jobs to River.
package riveradapter

import (
	"context"

	"github.com/riverqueue/river"
)

// Inserter inserts in the transaction already carried by ctx. Bootstrap
// supplies the bridge to the platform's transaction and jobs client.
type Inserter interface {
	// InsertTx inserts one job: a test delivery's, in its write's
	// transaction (M8 P2c spec §2.11).
	InsertTx(context.Context, river.JobArgs, *river.InsertOpts) error
	// InsertManyTx inserts the jobs at once, each with its own options: a
	// publication's deliveries (M8 P2c spec §2.8).
	InsertManyTx(context.Context, []river.InsertManyParams) error
}
