package httpadapter

import (
	"context"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue/adapter/http/gen"
	"github.com/open-nerve/NerveProject/server/internal/modules/issue/app"
)

type ListAttachmentsUseCase interface {
	Execute(context.Context, uuid.UUID, *int, *string) (app.AttachmentPage, error)
}

func (h handler) ListIssueAttachments(ctx context.Context, req gen.ListIssueAttachmentsRequestObject) (gen.ListIssueAttachmentsResponseObject, error) {
	p, err := h.uc.ListIssueAttachments.Execute(ctx, req.IssueID, req.Params.Limit, req.Params.Cursor)
	if err != nil {
		return nil, err
	}
	return gen.ListIssueAttachments200JSONResponse(attachmentPage(p)), nil
}
func (h handler) ListCommentAttachments(ctx context.Context, req gen.ListCommentAttachmentsRequestObject) (gen.ListCommentAttachmentsResponseObject, error) {
	p, err := h.uc.ListCommentAttachments.Execute(ctx, req.CommentID, req.Params.Limit, req.Params.Cursor)
	if err != nil {
		return nil, err
	}
	return gen.ListCommentAttachments200JSONResponse(attachmentPage(p)), nil
}
func (h handler) ListDraftAttachments(ctx context.Context, req gen.ListDraftAttachmentsRequestObject) (gen.ListDraftAttachmentsResponseObject, error) {
	p, err := h.uc.ListDraftAttachments.Execute(ctx, req.DraftID, req.Params.Limit, req.Params.Cursor)
	if err != nil {
		return nil, err
	}
	return gen.ListDraftAttachments200JSONResponse(attachmentPage(p)), nil
}
func attachmentPage(p app.AttachmentPage) gen.AttachmentPage {
	out := gen.AttachmentPage{Data: make([]gen.Attachment, len(p.Data))}
	var cursor *string
	if p.NextCursor != "" {
		cursor = &p.NextCursor
	}
	out.NextCursor = orNull(cursor)
	for i, a := range p.Data {
		out.Data[i] = gen.Attachment{ID: a.ID, Name: a.Name, ContentType: a.ContentType, Size: a.Size, CreatedAt: a.CreatedAt, CreatedByID: orNull(a.CreatedByID)}
	}
	return out
}
