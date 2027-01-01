package app_test

import (
	"errors"
	"testing"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

func TestProjectScopeIdentifierUsesFullDirectoryAndExactKey(t *testing.T) {
	for _, hidden := range []bool{false, true} {
		uc, b, id := newGetByIdentifier()
		b.projects.projects[1].Identifier = "İ"
		if hidden {
			b.projects.projects[0].Identifier = "I"
		}
		ctx := shared.WithProjectScope(as(alice), alice, acme, []shared.ProjectGrant{{ProjectID: web}})
		if _, err := uc.Execute(ctx, "acme", "I-7"); !errors.Is(err, domain.ErrIssueNotFound) {
			t.Errorf("folded match accepted with hidden=%v: %v", hidden, err)
		}
		if item, err := uc.Execute(ctx, "acme", "İ-7"); err != nil || item.ID != id {
			t.Errorf("exact key rejected with hidden=%v: %v", hidden, err)
		}
	}
}
