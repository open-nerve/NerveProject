package asset

import (
	"context"
	"errors"
	"slices"
	"uuid"

	httpadapter "github.com/open-nerve/NerveProject/server/internal/modules/asset/adapter/http"
	"github.com/open-nerve/NerveProject/server/internal/modules/asset/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/asset/domain"
)

type (
	FileGuard    = app.FileGuard
	FileFacts    = app.FileFacts
	FileScopeRef = domain.Scope
	NewFile      = domain.NewAsset
	FilePurpose  = domain.Purpose
)

const (
	FileAttachment       = domain.IssueAttachment
	FileDescription      = domain.IssueDescription
	FileComment          = domain.CommentAttachment
	FileDraft            = domain.DraftIssueAttachment
	FileDraftDescription = domain.DraftIssueDescription
)

type fileReads interface {
	app.AttachmentReader
	app.DraftPreparationReader
}
type DelegatedFiles struct {
	read   *app.Get
	open   *app.ResolveContent
	access *app.Access
	rows   fileReads
	size   int64
	uc     httpadapter.UseCases
}

func (m *Module) DelegatedFiles() DelegatedFiles { return m.files }
func (f DelegatedFiles) Inspect(ctx context.Context, q HostRequest) (Host, error) {
	return f.read.InspectHost(ctx, q)
}
func (f DelegatedFiles) Get(ctx context.Context, id uuid.UUID) (FileFacts, error) {
	return f.read.File(ctx, id)
}
func (f DelegatedFiles) Validate(in NewFile) error { return domain.ValidateNewAsset(in, f.size) }
func (f DelegatedFiles) List(ctx context.Context, h Host, user, after uuid.UUID, limit int) ([]FileFacts, error) {
	items, err := f.rows.ListAttachments(ctx, AttachmentRead{Host: ContentHost{WorkspaceID: h.WorkspaceID, ProjectID: h.ProjectID, IssueID: h.IssueID,
		CommentID: h.CommentID, DraftID: h.DraftID}, After: after, Limit: limit})
	if err != nil {
		return nil, err
	}
	var out []FileFacts
	seen := map[uuid.UUID]bool{}
	for _, item := range items {
		out = append(out, FileFacts{ID: item.ID, Name: item.Name, Host: h, Size: item.Size, ContentType: item.ContentType, Uploaded: true, Bound: true})
		seen[item.ID] = true
	}
	if h.DraftID != uuid.Nil() {
		rows, err := f.rows.ListDraftPreparations(ctx, app.DraftPreparationQuery{Host: h, ActorID: user, After: after, Limit: limit})
		if err != nil {
			return nil, err
		}
		for _, row := range rows {
			if seen[row.ID] {
				continue
			}
			fact, err := f.Get(ctx, row.ID)
			if err != nil {
				return nil, err
			}
			out = append(out, fact)
		}
	}
	slices.SortFunc(out, func(a, b FileFacts) int { return a.ID.Compare(b.ID) })
	return out[:min(len(out), limit)], nil
}
func (f DelegatedFiles) StartUpload(ctx context.Context, in NewFile, g FileGuard) (domain.SignedRequest, error) {
	result, err := f.uc.Prepare.Execute(app.WithFileGuard(ctx, g), in)
	return result.Upload, err
}
func (f DelegatedFiles) Open(ctx context.Context, id uuid.UUID, g FileGuard) (domain.SignedRequest, error) {
	return f.open.Open(app.WithFileGuard(ctx, g), id, f.access)
}
func (f DelegatedFiles) Complete(ctx context.Context, id uuid.UUID, g FileGuard) error {
	_, err := f.uc.Complete.Execute(app.WithFileGuard(ctx, g), id)
	return err
}
func (f DelegatedFiles) Copy(ctx context.Context, id uuid.UUID, to NewFile, g FileGuard) error {
	_, err := f.uc.Duplicate.Execute(app.WithFileGuard(ctx, g), id, domain.DuplicateAsset{Purpose: to.Purpose, Scope: to.Scope})
	return err
}
func (f DelegatedFiles) Remove(ctx context.Context, id uuid.UUID, g FileGuard) error {
	return f.uc.Delete.Execute(app.WithFileGuard(ctx, g), id)
}

// CopyPublished consults the sealed object's committed proof. It never
// reissues a copy or exposes the object's address to the caller.
func (p Provided) CopyPublished(ctx context.Context, target, candidate uuid.UUID) (bool, error) {
	row, err := p.store.FindAsset(ctx, target)
	if errors.Is(err, domain.ErrAssetNotFound) {
		return false, nil
	}
	if err != nil {
		return false, err
	}
	return row.ID == target && row.Metadata.Origin == domain.OriginCopy && row.Published() && row.Metadata.Final.Key.ObjectID() == candidate, nil
}
