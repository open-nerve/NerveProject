package app

import (
	"context"
	"errors"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

type AttachmentAccess interface {
	Inspect(context.Context, shared.Actor, AssetRequest) (AssetHost, error)
}
type ListAttachmentsDeps struct {
	Access AttachmentAccess
	Rows   AttachmentReader
	ReadTx shared.TxManager
}

// ListAttachments lists the attachments of one kind of host: its kind for
// AttachmentAccess, the word its cursors name it by, and its 404.
type ListAttachments struct {
	host    AssetHostKind
	cursor  string
	missing error
	d       ListAttachmentsDeps
}
type AttachmentPage struct {
	Data       []Attachment
	NextCursor string
}

func NewListIssueAttachments(d ListAttachmentsDeps) *ListAttachments {
	return &ListAttachments{host: AssetIssue, cursor: "issue", missing: domain.ErrIssueNotFound, d: d}
}

func NewListCommentAttachments(d ListAttachmentsDeps) *ListAttachments {
	return &ListAttachments{host: AssetComment, cursor: "comment", missing: domain.ErrCommentNotFound, d: d}
}

func NewListDraftAttachments(d ListAttachmentsDeps) *ListAttachments {
	return &ListAttachments{host: AssetDraft, cursor: "draft", missing: domain.ErrDraftNotFound, d: d}
}

func (u *ListAttachments) Execute(ctx context.Context, id uuid.UUID, limit *int, cursor *string) (AttachmentPage, error) {
	actor, err := shared.RequireActor(ctx)
	if err != nil {
		return AttachmentPage{}, err
	}
	size, err := shared.PageSize(limit)
	if err != nil {
		return AttachmentPage{}, err
	}
	after := uuid.Nil()
	if cursor != nil {
		after, err = domain.DecodeAttachmentCursor(*cursor, u.cursor, id)
		if err != nil {
			return AttachmentPage{}, err
		}
	}
	if id == uuid.Nil() {
		return AttachmentPage{}, u.missing
	}
	page := AttachmentPage{Data: []Attachment{}}
	err = u.d.ReadTx.WithinTx(ctx, func(ctx context.Context) error {
		h, err := u.d.Access.Inspect(ctx, actor, AssetRequest{ID: id, Kind: u.host, Intent: AssetRead})
		if err != nil {
			return err
		}
		rows, err := u.d.Rows.ListAttachments(ctx, AttachmentRead{Host: ContentHost(h), After: after, Limit: size + 1})
		if err != nil {
			return err
		}
		if len(rows) > size+1 {
			return errors.New("attachment reader exceeded page limit")
		}
		previous := after
		for _, row := range rows {
			if row.ID.Compare(previous) <= 0 {
				return errors.New("attachment reader returned an invalid order")
			}
			previous = row.ID
		}
		if len(rows) > size {
			rows = rows[:size]
			page.NextCursor, err = domain.EncodeAttachmentCursor(u.cursor, id, rows[len(rows)-1].ID)
			if err != nil {
				return err
			}
		}
		page.Data = append(page.Data, rows...)
		return nil
	})
	if err != nil {
		return AttachmentPage{}, err
	}
	return page, nil
}
