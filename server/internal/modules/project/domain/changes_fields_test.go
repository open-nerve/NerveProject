package domain_test

import (
	"testing"

	"github.com/open-nerve/NerveProject/server/internal/modules/project/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared/sharedtest"
)

// Each field of a project is a field ProjectChanges compares or one named here with why it is no field of a change
// (M8 P2a spec 2.2, 2.6, R5), so that a field added to Project is neither compared nor excluded, and fails this, until
// its change is decided: else a PATCH of it alone would write it, yet publish nothing.
func TestProjectChangesCoverEveryField(t *testing.T) {
	sharedtest.ChangesCoverEveryField(t, domain.ProjectChanges, map[string]string{
		"ID":          "the project itself, the event's entity",
		"WorkspaceID": "its workspace, the event's, which no write changes",
		"CoverImage":  "the uploaded cover's signed address, read for the caller, not stored",
		"ArchivedAt":  "its archive and unarchive, which publish events of their own",
		"CreatedAt":   "stamped once, by its creation",
		"UpdatedAt":   "stamped by each write, a change of nothing too",
		"MemberRole":  "the caller's view: his role in it",
		"SortOrder":   "the caller's view: its place in his sidebar",
		"MemberIDs":   "its members, which the member writes change",
	})
}
