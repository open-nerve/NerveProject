package planning

import (
	riveradapter "github.com/open-nerve/NerveProject/server/internal/modules/planning/adapter/river"
	"github.com/open-nerve/NerveProject/server/internal/modules/planning/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// EventTypes declares the event types the module publishes: a cycle's and a
// module's deletion (M6 P3a spec R6), and their archive (M7 P3c spec 2.6);
// then a cycle's creation, change and unarchive, and a module's (M8 P2a spec
// 2.5).
func EventTypes() []string {
	return []string{domain.EventCycleDeleted, domain.EventModuleDeleted, domain.EventCycleArchived, domain.EventModuleArchived,
		domain.EventCycleCreated, domain.EventCycleUpdated, domain.EventCycleUnarchived,
		domain.EventModuleCreated, domain.EventModuleUpdated, domain.EventModuleUnarchived}
}

// Subscribers composes the module's transactional consumers independently of
// New: the deletion of a deleted project's rows of every table of the module's.
// It reads and writes nothing itself, so it needs none of Provide's adapters.
func Subscribers(_ Provided, inserter riveradapter.Inserter) []shared.EventSubscriber {
	return []shared.EventSubscriber{shared.OnParentDeletion("planning_delete_rows_on_deletion", riveradapter.EnqueueDeleteRows(inserter))}
}
