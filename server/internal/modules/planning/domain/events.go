package domain

// The events the module publishes, each in the transaction of the write it
// tells of, after that write. A cycle's and a module's deletion (M6 P3a spec
// 2.5, R6): each names the deleted cycle or module, its workspace and
// project, the account that deleted it and the moment, and, as its one
// change, its name before the deletion, which a module that cannot read the
// cycles' and modules' tables writes into the work items' activity. A
// cycle's and a module's creation, change, archive and unarchive (M8 P2a spec
// 2.5; M7 P3c spec 2.6, R3): each names the cycle or module, its workspace
// and project, the account that wrote it and the moment its write stamped,
// archived_at's for an archive; a change carries the fields it changes
// (CycleChanges, ModuleChanges), the others no change (M8 P2a spec R3). A write
// of nothing publishes none: a change of nothing, an archive of one archived
// already and an unarchive of one not archived write nothing (M8 P2a spec R4).
const (
	EventCycleDeleted     = "planning.cycle_deleted"
	EventModuleDeleted    = "planning.module_deleted"
	EventCycleArchived    = "planning.cycle_archived"
	EventModuleArchived   = "planning.module_archived"
	EventCycleCreated     = "planning.cycle_created"
	EventCycleUpdated     = "planning.cycle_updated"
	EventCycleUnarchived  = "planning.cycle_unarchived"
	EventModuleCreated    = "planning.module_created"
	EventModuleUpdated    = "planning.module_updated"
	EventModuleUnarchived = "planning.module_unarchived"
)
