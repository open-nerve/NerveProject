package bootstrap

import (
	"testing"

	issuedomain "github.com/open-nerve/NerveProject/server/internal/modules/issue/domain"
	webhookdomain "github.com/open-nerve/NerveProject/server/internal/modules/webhook/domain"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver/apitest"
)

// The webhook domain reads a relation at its other end as the issue module does (M8 P2c spec §2.12, R5): the domain,
// which cannot import issue, keeps a table of its own; for each relation type the contract names
// (IssueRelation.relation_type), the table's reading is issue's RelationType.Reversed, blocked_by and blocking each
// the other, relates_to and duplicate themselves. A fifth type in the contract fails here until both read it.
func TestWebhookRelationReadingsAreTheIssueModules(t *testing.T) {
	t.Parallel()
	types := apitest.Load(t).Enum(t, "IssueRelation", "relation_type")
	if len(types) != 4 {
		t.Errorf("the contract's relation types %q; want the four", types)
	}
	for _, typ := range types {
		got, ok := webhookdomain.OtherEndReads(typ)
		if want := string(issuedomain.RelationType(typ).Reversed()); !ok || got != want {
			t.Errorf("the webhook domain reads %s at the other end as %q, %t; issue reads it %q", typ, got, ok, want)
		}
	}
}
