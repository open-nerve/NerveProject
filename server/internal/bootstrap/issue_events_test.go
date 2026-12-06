package bootstrap

import (
	"context"

	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// issueEvents is the publisher the test-side issue module entry
// (newIssueModuleWithConfig) and its helpers take, the module's two in
// one: Events and BatchEvents (M8 P2a spec 2.7, R13). The app's dispatcher,
// discardIssueEvents and the tests' own publishers are both.
type issueEvents interface {
	shared.EventPublisher
	shared.EventBatchPublisher
}

// discardIssueEvents keeps existing write fixtures explicit about their
// publisher; publishing integration tests supply their own dispatcher.
type discardIssueEvents struct{}

func (discardIssueEvents) Publish(context.Context, shared.Event) error { return nil }

func (discardIssueEvents) PublishAll(context.Context, []shared.Event) error { return nil }
