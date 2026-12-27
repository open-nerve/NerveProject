package httpadapter

import (
	"context"
	"encoding/json"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue/adapter/http/gen"
	"github.com/open-nerve/NerveProject/server/internal/modules/issue/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/issue/domain"
)

type ListDraftsUseCase interface {
	Execute(context.Context, string, *int, *string) (app.DraftPage, error)
}
type GetDraftUseCase interface {
	Execute(context.Context, uuid.UUID) (domain.Draft, error)
}
type CreateDraftUseCase interface {
	Execute(context.Context, string, domain.NewDraft) (domain.Draft, error)
}
type UpdateDraftUseCase interface {
	Execute(context.Context, uuid.UUID, domain.DraftPatch) (domain.Draft, error)
}
type DeleteDraftUseCase interface {
	Execute(context.Context, uuid.UUID) error
}

func (h handler) ListDrafts(ctx context.Context, req gen.ListDraftsRequestObject) (gen.ListDraftsResponseObject, error) {
	page, err := h.uc.ListDrafts.Execute(ctx, req.Slug, req.Params.Limit, req.Params.Cursor)
	if err != nil {
		return nil, err
	}
	rows := make([]gen.Draft, 0, len(page.Data))
	for _, d := range page.Data {
		rows = append(rows, draftResponse(d))
	}
	return gen.ListDrafts200JSONResponse{Data: rows, NextCursor: orNull(page.NextCursor), Total: page.Total}, nil
}
func (h handler) GetDraft(ctx context.Context, req gen.GetDraftRequestObject) (gen.GetDraftResponseObject, error) {
	d, err := h.uc.GetDraft.Execute(ctx, req.DraftID)
	if err != nil {
		return nil, err
	}
	return gen.GetDraft200JSONResponse(draftResponse(d)), nil
}
func (h handler) CreateDraft(ctx context.Context, req gen.CreateDraftRequestObject) (gen.CreateDraftResponseObject, error) {
	payload, err := json.Marshal(req.Body.Payload)
	if err != nil {
		return nil, err
	}
	_, project := given(req.Body.ProjectID)
	d, err := h.uc.CreateDraft.Execute(ctx, req.Slug, domain.NewDraft{ProjectID: project, Payload: payload})
	if err != nil {
		return nil, err
	}
	return gen.CreateDraft201JSONResponse(draftResponse(d)), nil
}
func (h handler) UpdateDraft(ctx context.Context, req gen.UpdateDraftRequestObject) (gen.UpdateDraftResponseObject, error) {
	in := domain.DraftPatch{SetPayload: req.Body.Payload != nil}
	in.SetProject, in.ProjectID = given(req.Body.ProjectID)
	if in.SetPayload {
		payload, err := json.Marshal(req.Body.Payload)
		if err != nil {
			return nil, err
		}
		in.Payload = payload
	}
	d, err := h.uc.UpdateDraft.Execute(ctx, req.DraftID, in)
	if err != nil {
		return nil, err
	}
	return gen.UpdateDraft200JSONResponse(draftResponse(d)), nil
}
func (h handler) DeleteDraft(ctx context.Context, req gen.DeleteDraftRequestObject) (gen.DeleteDraftResponseObject, error) {
	if err := h.uc.DeleteDraft.Execute(ctx, req.DraftID); err != nil {
		return nil, err
	}
	return gen.DeleteDraft204Response{}, nil
}

func draftResponse(d domain.Draft) gen.Draft {
	return gen.Draft{ID: d.ID, WorkspaceID: d.WorkspaceID, ProjectID: orNull(d.ProjectID), Payload: draftPayload(d.Payload), CreatedAt: d.CreatedAt, UpdatedAt: d.UpdatedAt}
}

// draftPayload is what a draft holds, raw, as the API shows it. It is stored
// as it was sent, so one saved before a change of IssueCreate that did not
// migrate the drafts may have a field whose type is not today's, or a key
// that is no field today: each is left out, and the rest shown, for its
// author to fill in again. The draft keeps it until he saves; publishing
// refuses it. A value today's type holds is shown even when it is no longer
// one that is taken: that too publishing refuses.
func draftPayload(raw json.RawMessage) gen.IssueDraftPayload {
	var whole gen.IssueDraftPayload
	if json.Unmarshal(raw, &whole) == nil {
		return whole
	}
	var fields map[string]json.RawMessage
	_ = json.Unmarshal(raw, &fields) // an object: the column holds nothing else
	var readable gen.IssueDraftPayload
	for name, value := range fields {
		alone, err := json.Marshal(map[string]json.RawMessage{name: value})
		if with := readable; err == nil && json.Unmarshal(alone, &with) == nil {
			readable = with
		}
	}
	return readable
}

// PublishDraftUseCase consumes only the stored draft.
type PublishDraftUseCase interface {
	Execute(context.Context, uuid.UUID) (domain.Issue, error)
}

func (h handler) PublishDraft(ctx context.Context, req gen.PublishDraftRequestObject) (gen.PublishDraftResponseObject, error) {
	i, err := h.uc.PublishDraft.Execute(ctx, req.DraftID)
	if err != nil {
		return nil, err
	}
	return gen.PublishDraft201JSONResponse(issueDetail(i)), nil
}
