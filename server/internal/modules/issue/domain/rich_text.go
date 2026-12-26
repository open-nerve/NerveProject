package domain

import "uuid"

// RichText is a description or a comment cleaned for storage, with what its
// writes read of it.
type RichText struct {
	HTML, Text string
	// MentionIDs are the accounts it mentions and ImageIDs the assets its
	// images show, in the order of the body, one it names twice twice.
	MentionIDs, ImageIDs []uuid.UUID
	// HasImage counts an image that shows no asset too.
	HasImage bool
}

// EmptyComment reports whether a comment of r would show nothing.
func (r RichText) EmptyComment() bool {
	return r.Text == "" && len(r.MentionIDs) == 0 && !r.HasImage
}
