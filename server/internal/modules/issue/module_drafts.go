package issue

import (
	"context"
	"encoding/json"
	"strings"
	"time"
	"uuid"

	httpadapter "github.com/open-nerve/NerveProject/server/internal/modules/issue/adapter/http"
	"github.com/open-nerve/NerveProject/server/internal/modules/issue/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/issue/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

func (m *Module) HasOwnDraft(ctx context.Context, workspace, project, id uuid.UUID) bool {
	d, err := m.uc.GetDraft.Execute(ctx, id)
	return err == nil && d.WorkspaceID == workspace && (d.ProjectID == nil && project == uuid.Nil() || d.ProjectID != nil && *d.ProjectID == project)
}

type DraftFileEffect = app.DraftFileEffect

type OwnDraft struct {
	ID, Project               uuid.UUID
	Revision, Title, Priority string
	Missing                   []string
	Ready                     bool
}

func (m *Module) ReadOwnDraft(ctx context.Context, workspace, project, id uuid.UUID, res NativeResources) (OwnDraft, error) {
	d, err := m.uc.GetDraft.Execute(ctx, id)
	if err != nil {
		return OwnDraft{}, err
	}
	if d.WorkspaceID != workspace || d.ProjectID == nil && project != uuid.Nil() || d.ProjectID != nil && *d.ProjectID != project {
		return OwnDraft{}, shared.ErrNotVisible
	}
	return m.ownDraft(ctx, d, res)
}

func (m *Module) OwnDrafts(ctx context.Context, slug string, project uuid.UUID, all bool, cursor string, res NativeResources) ([]OwnDraft, int64, string, error) {
	var after *string
	if cursor != "" {
		after = &cursor
	}
	page, err := m.native.ListDrafts.InScope(ctx, slug, new(6), after, project, all)
	if err != nil {
		return nil, 0, "", err
	}
	rows := make([]OwnDraft, len(page.Data))
	for n, item := range page.Data {
		rows[n], err = m.ownDraft(ctx, item, res)
		if err != nil {
			return nil, 0, "", err
		}
	}
	next := ""
	if page.NextCursor != nil {
		next = *page.NextCursor
	}
	return rows, page.Total, next, nil
}

func (m *Module) ownDraft(ctx context.Context, d domain.Draft, res NativeResources) (OwnDraft, error) {
	var in struct {
		Title    string `json:"name"`
		Priority string `json:"priority"`
	}
	if err := json.Unmarshal(d.Payload, &in); err != nil {
		return OwnDraft{}, err
	}
	out := OwnDraft{ID: d.ID, Title: in.Title, Revision: d.UpdatedAt.UTC().Format(time.RFC3339Nano), Priority: in.Priority, Missing: []string{}}
	if d.ProjectID == nil {
		out.Missing = append(out.Missing, "project")
	} else {
		out.Project = *d.ProjectID
	}
	if _, ok := shared.ProjectBoundary(ctx, d.CreatedByID, d.WorkspaceID, out.Project); !ok {
		return OwnDraft{}, shared.ErrNotVisible
	}
	if strings.TrimSpace(out.Title) == "" {
		out.Missing = append(out.Missing, "title")
	}
	q := DraftAssetRequest{ActorID: d.CreatedByID, WorkspaceID: d.WorkspaceID, DraftID: d.ID, OldProjectID: d.ProjectID, NewProjectID: d.ProjectID}
	files, err := res.DraftEffects(ctx, q, false, false, time.Time{})
	if err != nil {
		return OwnDraft{}, err
	}
	for _, f := range files {
		if !f.Ready {
			out.Missing = append(out.Missing, "file_upload")
			break
		}
	}
	if len(out.Missing) == 0 {
		_, err := (httpadapter.IssueCreatePayloadDecoder{}).DecodeCreatePayload(d.Payload)
		if err != nil {
			out.Missing = append(out.Missing, "payload")
		}
	}
	out.Ready = len(out.Missing) == 0
	return out, nil
}
