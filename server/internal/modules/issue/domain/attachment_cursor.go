package domain

import (
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// attachmentCursor is where a page of a host's attachments ends: the host,
// its kind and id, so that a cursor of one host reads no page of another's;
// and the last row's id, the list's order.
type attachmentCursor struct {
	Kind  string    `json:"kind"`
	ID    uuid.UUID `json:"id"`
	After uuid.UUID `json:"after"`
}

// EncodeAttachmentCursor is the cursor after the attachment after of the host
// of kind and id.
func EncodeAttachmentCursor(kind string, id, after uuid.UUID) (string, error) {
	return shared.EncodeCursor(attachmentCursor{Kind: kind, ID: id, After: after})
}

// DecodeAttachmentCursor is the attachment the cursor of the host of kind and
// id is after; the cursor of another host is none this list can read.
func DecodeAttachmentCursor(cursor, kind string, id uuid.UUID) (uuid.UUID, error) {
	var c attachmentCursor
	if err := shared.DecodeCursor(cursor, &c); err != nil {
		return uuid.Nil(), err
	}
	if c.Kind != kind || c.ID != id || c.After == uuid.Nil() {
		return uuid.Nil(), shared.InvalidCursor()
	}
	return c.After, nil
}
