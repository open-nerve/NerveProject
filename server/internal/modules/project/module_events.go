package project

import "github.com/open-nerve/NerveProject/server/internal/modules/project/domain"

// EventTypes declares the archive and deletion events, then the creation,
// change and unarchive events (M8 P2a spec 2.6); the request publisher is wired
// separately.
func EventTypes() []string {
	return []string{domain.EventArchived, "project.deleted", domain.EventCreated, domain.EventUpdated, domain.EventUnarchived}
}
