package app

import "github.com/open-nerve/NerveProject/server/internal/modules/issue/domain"

// archivedRule is what the archive does to a write once it is decided (M4
// design 3.8): Locks.run refuses it there, unless the write says otherwise.
// A subscription is not decided by it: it is the caller's own, and goes
// through Locks.share.
type archivedRule uint8

const (
	// archivedRefuses, what a write that says nothing gets: an archived
	// project refuses it, then an archived work item does. Either is
	// read-only, and so is all that is under it.
	archivedRefuses archivedRule = iota
	// archivedItemAllows is a write that an archived work item takes as any
	// other, or answers for itself; an archived project still refuses it.
	archivedItemAllows
	// archivedRefusesLater is archivedRefuses for a write that has a refusal
	// of its own to come first: it calls held.refuseArchived after that.
	archivedRefusesLater
)

// refuse is r for the write that holds h.
func (r archivedRule) refuse(h held) error {
	switch r {
	case archivedRefuses:
		return h.refuseArchived()
	case archivedItemAllows:
		return h.refuseArchivedProject()
	default: // archivedRefusesLater
		return nil
	}
}

// refuseArchived refuses a write on h when its project is archived (409
// project.archived), then when its work item is (409 issue.archived); for
// one on either of two work items, when either's is.
func (h held) refuseArchived() error {
	if err := h.refuseArchivedProject(); err != nil {
		return err
	}
	if h.issue.ArchivedAt != nil || h.instead.issue.ArchivedAt != nil {
		return domain.ErrIssueArchived
	}
	return nil
}

func (h held) refuseArchivedProject() error {
	if h.project.Archived || h.instead.project.Archived {
		return domain.ErrProjectArchived
	}
	return nil
}
