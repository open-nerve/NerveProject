package project

import (
	"github.com/open-nerve/NerveProject/server/internal/modules/project/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// EventTypes declares the events the module publishes: a project's archive
// and deletion, then its creation, change and unarchive (M8 P2a spec 2.6).
func EventTypes() []string {
	return []string{domain.EventArchived, shared.EventProjectDeleted, domain.EventCreated, domain.EventUpdated, domain.EventUnarchived}
}
