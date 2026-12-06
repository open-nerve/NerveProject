package domain

// EventArchived is the event type of a project's archive (M7 P3c spec 2.6,
// R3), published in its transaction after archived_at is written: the
// project, its workspace, the account that archived it and the moment
// written, with no change; an unarchive publishes EventUnarchived. The
// string is also the code of ErrArchived, the 409 of a write on an archived
// project; the two are unrelated names in separate namespaces (an event
// type, a problem code) that happen to match, so neither is ever written as
// the other.
const EventArchived = "project.archived"

// The event types of a project's creation, change and unarchive (M8 P2a spec
// 2.6), each published in its write's transaction after the write: the
// project, its workspace, the account that wrote it and the moment the write
// stamped. Only a change carries changes, the fields it changes
// (ProjectChanges); a change of nothing publishes nothing, nor does an
// unarchive of a project not archived (M8 P2a spec R3, R4).
const (
	EventCreated    = "project.created"
	EventUpdated    = "project.updated"
	EventUnarchived = "project.unarchived"
)
