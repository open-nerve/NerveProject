package shared

import "uuid"

// RenderSeen is what a render port of a webhook delivery answers of a
// resource for its reader, the webhook's owner, at an attempt (M8 P2c spec
// 2.9, R6; M8 design 3.6's table): whether he reads it, and whether it is
// still there.
type RenderSeen int

// The three answers. The zero value is RenderHidden, so that a Rendering
// nothing filled in delivers nothing.
const (
	// RenderHidden: the reader does not read it, where the read API would
	// refuse him (ErrNotVisible and Forbidden alike), or its row is not
	// there, purged too. Nothing is delivered and nothing logged.
	RenderHidden RenderSeen = iota
	// RenderVisible: he reads it; Rendering.JSON is its data.
	RenderVisible
	// RenderGone: it is soft-deleted, and he reads it as its deleted row
	// has it. The webhook's domain composes its data of its id and
	// Rendering's ProjectID and IssueID.
	RenderGone
)

// Rendering is what a render port answers (M8 P2c spec 2.9, R6): Seen;
// JSON, the resource's data in its contract shape, for RenderVisible
// alone; and, for RenderGone alone, the project of the deleted resource
// and, for a comment, its work item, which its data names (M8 design 3.2).
// The issue, planning and project modules answer it; bootstrap dispatches
// to them by the resource's kind and converts nothing. With an error it is
// no answer, and Seen alone tells what had been judged by then: RenderVisible
// when he reads the resource, whose rendering then failed; else RenderHidden.
type Rendering struct {
	Seen      RenderSeen
	JSON      []byte
	ProjectID uuid.UUID
	IssueID   uuid.UUID
}
