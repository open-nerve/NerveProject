package project

import (
	"context"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/project/app"
)

// NotificationStates is the name of a work item's state, which the
// notification module's fan-out completes a notification's snapshot with (M7
// P1b spec 2.5, 2.6), read alone and without a lock: the fan-out holds a work
// item's row and takes no lock of a project, which the writes take before a
// work item's. It reads in the transaction ctx carries.
type NotificationStates interface {
	// NotificationState reads the name and the group of the project's
	// undeleted state stateID, its triage state too; found is false when
	// there is none.
	NotificationState(ctx context.Context, projectID, stateID uuid.UUID) (s NotificationState, found bool, err error)
}

// NotificationState is the value NotificationStates hands over: bootstrap
// converts it into notification's.
type NotificationState = app.NotificationState
