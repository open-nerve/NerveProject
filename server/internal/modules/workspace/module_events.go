package workspace

import "github.com/open-nerve/NerveProject/server/internal/shared"

// EventTypes declares the events the module publishes: a workspace's
// deletion.
func EventTypes() []string { return []string{shared.EventWorkspaceDeleted} }
