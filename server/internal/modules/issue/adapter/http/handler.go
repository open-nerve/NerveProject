// Package httpadapter serves the issue module's API: it implements the
// strict server that oapi-codegen generates from api/modules/issue.yaml
// into the gen package, and translates between the generated types and the
// use cases.
package httpadapter

import (
	"context"
	"log/slog"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue/adapter/http/gen"
	"github.com/open-nerve/NerveProject/server/internal/modules/issue/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/issue/domain"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver"
)

// CreateIssueUseCase is app.CreateIssue.
type CreateIssueUseCase interface {
	Execute(ctx context.Context, projectID uuid.UUID, in domain.NewIssue) (domain.Issue, error)
}

// SubmitIntakeIssueUseCase is app.SubmitIntakeIssue.
type SubmitIntakeIssueUseCase interface {
	Execute(ctx context.Context, projectID uuid.UUID, in domain.NewIntakeIssue) (domain.Issue, error)
}

// TriageIntakeIssueUseCase is app.TriageIntakeIssue.
type TriageIntakeIssueUseCase interface {
	Execute(ctx context.Context, id uuid.UUID, t domain.Triage) (domain.Issue, error)
}

// ListIntakeIssuesUseCase is app.ListIntakeIssues.
type ListIntakeIssuesUseCase interface {
	Execute(ctx context.Context, projectID uuid.UUID, raw map[string][]string) (app.IntakeIssuePage, error)
}

// CountIntakeIssuesUseCase is app.CountIntakeIssues.
type CountIntakeIssuesUseCase interface {
	Execute(ctx context.Context, slug string) ([]app.IntakeCount, error)
}

// UpdateIntakeIssueUseCase is app.UpdateIntakeIssue.
type UpdateIntakeIssueUseCase interface {
	Execute(ctx context.Context, id uuid.UUID, edit domain.IntakeIssueUpdate) (domain.Issue, error)
}

// DeleteIntakeIssueUseCase is app.DeleteIntakeIssue.
type DeleteIntakeIssueUseCase interface {
	Execute(ctx context.Context, id uuid.UUID) error
}

// GetIssueUseCase is app.GetIssue.
type GetIssueUseCase interface {
	Execute(ctx context.Context, id uuid.UUID) (domain.Issue, error)
}

// GetIssueByIdentifierUseCase is app.GetIssueByIdentifier.
type GetIssueByIdentifierUseCase interface {
	Execute(ctx context.Context, slug, identifier string) (domain.Issue, error)
}

// UpdateIssueUseCase is app.UpdateIssue.
type UpdateIssueUseCase interface {
	Execute(ctx context.Context, id uuid.UUID, p domain.IssuePatch) (domain.Issue, error)
}

// DeleteIssueUseCase is app.DeleteIssue.
type DeleteIssueUseCase interface {
	Execute(ctx context.Context, id uuid.UUID) error
}

// ArchiveIssueUseCase is app.ArchiveIssue, and app.UnarchiveIssue.
type ArchiveIssueUseCase interface {
	Execute(ctx context.Context, id uuid.UUID) (domain.Issue, error)
}

// ListSubIssuesUseCase is app.ListSubIssues.
type ListSubIssuesUseCase interface {
	Execute(ctx context.Context, id uuid.UUID) ([]domain.IssueSummary, error)
}

// AddSubIssuesUseCase is app.AddSubIssues.
type AddSubIssuesUseCase interface {
	Execute(ctx context.Context, id uuid.UUID, ids []uuid.UUID) ([]domain.IssueSummary, error)
}

// ListIssueRelationsUseCase is app.ListIssueRelations.
type ListIssueRelationsUseCase interface {
	Execute(ctx context.Context, id uuid.UUID) ([]app.IssueRelation, error)
}

// CreateIssueRelationsUseCase is app.CreateIssueRelations.
type CreateIssueRelationsUseCase interface {
	Execute(ctx context.Context, id uuid.UUID, t domain.RelationType, ids []uuid.UUID) ([]app.IssueRelation, error)
}

// DeleteIssueRelationUseCase is app.DeleteIssueRelation.
type DeleteIssueRelationUseCase interface {
	Execute(ctx context.Context, id uuid.UUID) error
}

// CreateIssueCommentUseCase creates a comment on the named issue.
type CreateIssueCommentUseCase interface {
	Execute(context.Context, uuid.UUID, domain.NewComment) (domain.Comment, error)
}

// ListIssueCommentsUseCase lists a page, retaining absent query values.
type ListIssueCommentsUseCase interface {
	Execute(context.Context, uuid.UUID, *int, *string) (app.CommentPage, error)
}

// UpdateIssueCommentUseCase edits a comment.
type UpdateIssueCommentUseCase interface {
	Execute(context.Context, uuid.UUID, string) (domain.Comment, error)
}

// DeleteIssueCommentUseCase deletes a comment.
type DeleteIssueCommentUseCase interface {
	Execute(context.Context, uuid.UUID) error
}

// AddCommentReactionUseCase adds the caller's reaction on a comment.
type AddCommentReactionUseCase interface {
	Execute(context.Context, uuid.UUID, string) (domain.CommentReaction, error)
}

// AddIssueReactionUseCase adds the caller's reaction.
type AddIssueReactionUseCase interface {
	Execute(context.Context, uuid.UUID, string) (domain.IssueReaction, error)
}

// RemoveIssueReactionUseCase removes the caller's reaction.
type RemoveIssueReactionUseCase interface {
	Execute(context.Context, uuid.UUID, string) error
}

// ListIssueReactionsUseCase reads live reactions.
type ListIssueReactionsUseCase interface {
	Execute(context.Context, uuid.UUID) ([]domain.IssueReaction, error)
}

// ListDescriptionVersionsUseCase retains optional page query values.
type ListDescriptionVersionsUseCase interface {
	Execute(context.Context, uuid.UUID, *int, *string) (app.DescriptionVersionPage, error)
}

// GetDescriptionVersionUseCase reads one saved description.
type GetDescriptionVersionUseCase interface {
	Execute(context.Context, uuid.UUID) (domain.DescriptionVersion, error)
}

// ListIssueActivitiesUseCase reads a page with historical reference visibility.
type ListIssueActivitiesUseCase interface {
	Execute(context.Context, uuid.UUID, *int, *string) (app.ActivityPage, error)
}

// ListMemberIssuesUseCase reads target relationships in the caller scope.
type ListMemberIssuesUseCase interface {
	Execute(context.Context, string, uuid.UUID, map[string][]string) (app.IssueListPage, error)
}

// ListWorkspaceIssuesUseCase reads the caller's ordinary scope in a workspace.
type ListWorkspaceIssuesUseCase interface {
	Execute(context.Context, string, map[string][]string) (app.IssueListPage, error)
}

// ListIssuesUseCase reads the explicitly authorized project scope.
type ListIssuesUseCase interface {
	Execute(context.Context, uuid.UUID, map[string][]string) (app.IssueListPage, error)
}

// SearchIssuesUseCase searches the caller's ordinary visible projects.
type SearchIssuesUseCase interface {
	Execute(context.Context, string, map[string][]string) ([]domain.IssueSummary, error)
}

// UseCases are the use cases behind the module's operations.
type UseCases struct {
	ListIssueAttachments    ListAttachmentsUseCase
	ListCommentAttachments  ListAttachmentsUseCase
	ListDraftAttachments    ListAttachmentsUseCase
	SearchIssues            SearchIssuesUseCase
	PublishDraft            PublishDraftUseCase
	ListDrafts              ListDraftsUseCase
	GetDraft                GetDraftUseCase
	CreateDraft             CreateDraftUseCase
	UpdateDraft             UpdateDraftUseCase
	DeleteDraft             DeleteDraftUseCase
	UpdateIssueLink         UpdateIssueLinkUseCase
	DeleteIssueLink         DeleteIssueLinkUseCase
	CreateIssueLink         CreateIssueLinkUseCase
	ListIssueLinks          ListIssueLinksUseCase
	ListMemberIssues        ListMemberIssuesUseCase
	ListWorkspaceIssues     ListWorkspaceIssuesUseCase
	ListIssues              ListIssuesUseCase
	ListIssueActivities     ListIssueActivitiesUseCase
	ListDescriptionVersions ListDescriptionVersionsUseCase
	GetDescriptionVersion   GetDescriptionVersionUseCase
	AddCommentReaction      AddCommentReactionUseCase
	RemoveCommentReaction   RemoveIssueReactionUseCase
	AddIssueReaction        AddIssueReactionUseCase
	RemoveIssueReaction     RemoveIssueReactionUseCase
	ListIssueReactions      ListIssueReactionsUseCase
	UpdateIssueComment      UpdateIssueCommentUseCase
	DeleteIssueComment      DeleteIssueCommentUseCase
	CreateIssueComment      CreateIssueCommentUseCase
	ListIssueComments       ListIssueCommentsUseCase
	CreateIssue             CreateIssueUseCase
	SubmitIntakeIssue       SubmitIntakeIssueUseCase
	TriageIntakeIssue       TriageIntakeIssueUseCase
	ListIntakeIssues        ListIntakeIssuesUseCase
	CountIntakeIssues       CountIntakeIssuesUseCase
	UpdateIntakeIssue       UpdateIntakeIssueUseCase
	DeleteIntakeIssue       DeleteIntakeIssueUseCase
	GetIssue                GetIssueUseCase
	GetIssueByIdentifier    GetIssueByIdentifierUseCase
	UpdateIssue             UpdateIssueUseCase
	DeleteIssue             DeleteIssueUseCase
	ArchiveIssue            ArchiveIssueUseCase
	UnarchiveIssue          ArchiveIssueUseCase
	SubscribeIssue          SubscriptionUseCase
	UnsubscribeIssue        SubscriptionUseCase
	ListSubIssues           ListSubIssuesUseCase
	AddSubIssues            AddSubIssuesUseCase
	ListIssueRelations      ListIssueRelationsUseCase
	CreateIssueRelations    CreateIssueRelationsUseCase
	DeleteIssueRelation     DeleteIssueRelationUseCase
}

// Register mounts the module's routes on router behind api's per-route
// middlewares; api.Errors answers binding, decoding and handler errors.
// Every operation needs a token.
func Register(router *httpserver.Router, api *httpserver.API, uc UseCases, logger *slog.Logger) {
	strict := gen.NewStrictHandlerWithOptions(handler{uc: uc, logger: logger}, nil, gen.StrictHTTPServerOptions{
		RequestErrorHandlerFunc:  api.Errors.BodyError,
		ResponseErrorHandlerFunc: api.Errors.Write,
	})
	middlewares := []gen.MiddlewareFunc{draftPublishBody(api)}
	for _, m := range api.Middlewares(gen.BodyShapes()) {
		middlewares = append(middlewares, m)
	}
	gen.HandlerWithOptions(strict, gen.StdHTTPServerOptions{
		BaseRouter:       api.Operations(router, gen.ParamShapes()),
		Middlewares:      middlewares,
		ErrorHandlerFunc: api.Errors.BadRequest,
	})
}

// handler implements gen.StrictServerInterface.
type handler struct {
	uc     UseCases
	logger *slog.Logger
}
