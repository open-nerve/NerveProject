package app

import (
	"testing"
	"time"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue/domain"
)

// What the archive answers a write, by what the write says of it: one that
// says nothing is refused on anything archived, the project's refusal first,
// whichever of two work items it is.
func TestTheArchiveRefusesAWriteUnlessItSaysOtherwise(t *testing.T) {
	for _, w := range []write{projectWrite{}, issueWrite{}, reachingWrite{}, eitherWrite{}} {
		if w.whenArchived() != archivedRefuses {
			t.Errorf("a %T that says nothing is not refused by the archive", w)
		}
	}
	at := time.Date(2026, 11, 1, 0, 0, 0, 0, time.UTC)
	project, item := LockedProject{Archived: true}, domain.Issue{ArchivedAt: &at}
	for _, tt := range []struct {
		name                string
		h                   held
		said, itself, later error // of a write that says nothing, answers for an archived work item itself, or refuses later
	}{
		{"nothing archived", held{}, nil, nil, nil},
		{"the work item", held{issue: item}, domain.ErrIssueArchived, nil, nil},
		{"the project", held{project: project}, domain.ErrProjectArchived, domain.ErrProjectArchived, nil},
		{"both", held{project: project, issue: item}, domain.ErrProjectArchived, domain.ErrProjectArchived, nil},
		{"the other work item", held{instead: end{issue: item}}, domain.ErrIssueArchived, nil, nil},
		{"the other's project", held{issue: item, instead: end{project: project}}, domain.ErrProjectArchived, domain.ErrProjectArchived, nil},
	} {
		t.Run(tt.name, func(t *testing.T) {
			if got := archivedRefuses.refuse(tt.h); got != tt.said {
				t.Errorf("%s archived: a write that says nothing gets %v; want %v", tt.name, got, tt.said)
			}
			if got := archivedItemAllows.refuse(tt.h); got != tt.itself {
				t.Errorf("%s archived: a write that answers for the work item itself gets %v; want %v", tt.name, got, tt.itself)
			}
			if got := archivedRefusesLater.refuse(tt.h); got != tt.later {
				t.Errorf("%s archived: a write that refuses later gets %v; want %v", tt.name, got, tt.later)
			}
		})
	}
}
