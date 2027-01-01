package app

import "github.com/open-nerve/NerveProject/server/internal/shared"

// CheckSetupIssue runs the native shape and content validators before
// project creation. References to future dictionary rows are separately
// checked against the approved preceding steps, then resolved by receipt.
func (s NativeStep) CheckSetupIssue() error {
	if s.Right != "W.create" {
		return shared.ErrNotVisible
	}
	_, err := s.create()
	return err
}
