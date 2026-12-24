package domain

import (
	"slices"
	"uuid"
)

// ContentIdentity excludes formatting and generated block identifiers.
// Unparsed is the HTML of a body whose structure could not be read, empty for
// any other: nothing else here tells such a body's links or images.
type ContentIdentity struct {
	Text       string
	MentionIDs []uuid.UUID
	Links      []string
	Checked    []bool
	Images     []ContentImage
	Unparsed   string
}

// ContentImage is an image by its source. Only one that MayNameAsset, the
// editor's own image, refers to an asset by its source; any other, an <img>,
// is content alone, even when its source reads as an asset's id.
type ContentImage struct {
	Source       string
	MayNameAsset bool
}

// RichText contains safe HTML and the content used by issue writes.
type RichText struct {
	HTML, Text           string
	Identity             ContentIdentity
	HasMention, HasImage bool
}

func (r RichText) EmptyComment() bool { return r.Text == "" && !r.HasMention && !r.HasImage }
func (i ContentIdentity) Equal(other ContentIdentity) bool {
	return i.Text == other.Text && i.Unparsed == other.Unparsed && slices.Equal(i.MentionIDs, other.MentionIDs) &&
		slices.Equal(i.Links, other.Links) && slices.Equal(i.Checked, other.Checked) && slices.Equal(i.Images, other.Images)
}

// AssetImageIDs selects canonical UUID references in content order, retaining
// duplicates. Every other image still participates in the content's identity.
func (i ContentIdentity) AssetImageIDs() []uuid.UUID {
	var ids []uuid.UUID
	for _, image := range i.Images {
		if !image.MayNameAsset {
			continue
		}
		if id, err := uuid.Parse(image.Source); err == nil && id.String() == image.Source {
			ids = append(ids, id)
		}
	}
	return ids
}
