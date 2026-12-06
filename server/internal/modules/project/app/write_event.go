package app

import (
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// projectEvent is the event kind of a write of the project id of workspace,
// which by made at at, the moment the write stamped (archived_at's for an
// archive): its creation, change, archive or unarchive (M8 P2a spec 2.6; M7 P3c
// spec 2.6, R3). Only a change carries changes, the fields it changes
// (domain.ProjectChanges); the others carry none (M8 P2a spec R3).
func projectEvent(kind string, workspace, id, by uuid.UUID, at time.Time, changes ...shared.Change) shared.Event {
	return shared.Event{ID: uuid.NewV7(), Type: kind, OccurredAt: at, WorkspaceID: workspace, ProjectID: id, ActorID: &by,
		Entity: shared.EntityRef{Kind: "project", ID: id}, Changes: changes}
}
