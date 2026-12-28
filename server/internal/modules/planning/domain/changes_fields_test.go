package domain_test

import (
	"testing"

	"github.com/open-nerve/NerveProject/server/internal/modules/planning/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared/sharedtest"
)

// Each field of a cycle, each of its dates alone, is a field CycleChanges compares or one named here with why it is no
// field of a change (M8 P2a spec 2.2, 2.5, R5), so that a field added to Cycle is neither compared nor excluded, and
// fails this, until its change is decided.
func TestCycleChangesCoverEveryField(t *testing.T) {
	sharedtest.ChangesCoverEveryField(t, domain.CycleChanges, map[string]string{
		"ID":          "the cycle itself, the event's entity",
		"ProjectID":   "its project, the event's, which no write changes",
		"WorkspaceID": "its workspace, the event's, which no write changes",
		"OwnedByID":   "its owner, written by its creation alone",
		"ArchivedAt":  "its archive and unarchive, which publish events of their own",
		"CreatedAt":   "stamped once, by its creation",
		"UpdatedAt":   "stamped by each write",
		"CreatedByID": "stamped once, by its creation",
		"UpdatedByID": "stamped by each write",
	})
}

// Each field of a module is a field ModuleChanges compares or one named here with why it is no field of a change
// (M8 P2a spec 2.2, 2.5, R5), so that a field added to Module is neither compared nor excluded, and fails this, until
// its change is decided.
func TestModuleChangesCoverEveryField(t *testing.T) {
	sharedtest.ChangesCoverEveryField(t, domain.ModuleChanges, map[string]string{
		"ID":          "the module itself, the event's entity",
		"ProjectID":   "its project, the event's, which no write changes",
		"WorkspaceID": "its workspace, the event's, which no write changes",
		"ArchivedAt":  "its archive and unarchive, which publish events of their own",
		"CreatedAt":   "stamped once, by its creation",
		"UpdatedAt":   "stamped by each write",
		"CreatedByID": "stamped once, by its creation",
		"UpdatedByID": "stamped by each write",
	})
}
