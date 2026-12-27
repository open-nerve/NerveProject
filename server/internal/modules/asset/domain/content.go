package domain

import "slices"

// IsOrdinaryAttachment identifies files that bind on publication to an existing
// content host. It does not grant access or imply that bytes are published.
func (a Asset) IsOrdinaryAttachment() bool {
	return a.hasReaders() && slices.Contains(scopes[a.Placement.Scope.Kind].attachments, a.Purpose)
}

// IsBoundContent makes a file eligible for its owner's authorization. Profile
// images and new-comment preparations never gain this eligibility.
func (a Asset) IsBoundContent() bool {
	return a.BoundAt != nil && a.hasReaders()
}

func (a Asset) hasReaders() bool {
	return a.Placement.Validate(a.Purpose) == nil && scopes[a.Placement.Scope.Kind].sharing == hostReaders
}
