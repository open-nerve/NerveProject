package app

import (
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// writeEvent is the event kind of a write of entity, a cycle or a module of
// the workspace's project, which by made at at, the moment the write stamped
// (archived_at's for an archive): its creation, change, archive or unarchive
// (M8 P2a spec 2.5; M7 P3c spec 2.6, R3). Only a change carries changes, the
// fields it changes (domain.CycleChanges, domain.ModuleChanges); the others
// carry none (M8 P2a spec R3).
func writeEvent(kind string, entity shared.EntityRef, workspace, project uuid.UUID, at time.Time, by uuid.UUID, changes ...shared.Change) shared.Event {
	return shared.Event{ID: uuid.NewV7(), Type: kind, OccurredAt: at, WorkspaceID: workspace, ProjectID: project, ActorID: &by, Entity: entity,
		Changes: changes}
}
