package postgresadapter

import (
	"context"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/asset/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/asset/domain"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres"
	"github.com/open-nerve/NerveProject/server/internal/shared/sharedtest"
)

func TestAFailureOfTheStoreIsAnError(t *testing.T) {
	w := newAssetWorld(t)
	a := w.asset(domain.ScopeIssue)
	issue := app.ContentHost{WorkspaceID: w.workspace, ProjectID: w.project, IssueID: w.issue}
	draft := app.Host{Scope: domain.Scope{Kind: domain.ScopeDraft, ID: w.draft}, WorkspaceID: w.workspace, DraftID: w.draft}
	if err := postgres.NewTxManager(w.pool, time.Second).WithinTx(t.Context(), func(ctx context.Context) error {
		sharedtest.StoreFailuresAreErrors(t, ctx, sharedtest.Store{Store: w.store, Given: map[string][]any{
			"CreateAsset":             {a},
			"SaveAsset":               {a},
			"DeleteScopeRows":         {domain.ScopeIssue, w.issue, domain.DeletionStamp{At: w.now}},
			"ListScope":               {domain.ScopeProject, w.project, a.ID, 1},
			"ListAttachments":         {app.AttachmentRead{Host: issue, Limit: 1}},
			"ListDraftPreparations":   {app.DraftPreparationQuery{ActorID: w.user, Host: draft, Limit: 1}},
			"ProjectAttachmentCounts": {[]uuid.UUID{w.project}, uuid.Nil(), 1000},
		}})
		return nil
	}); err != nil {
		t.Fatal(err)
	}
}
