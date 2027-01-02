package issue

import (
	"context"
	"net/url"
	"slices"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/issue/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// DetailRow contains no HTML, foreign activity identifiers, account IDs,
// preview metadata, or attachment addresses. Position stays inside the
// authenticated continuation, including when the delivery budget cuts a page.
type DetailRow struct {
	RelationID                                    uuid.UUID
	Revision                                      string
	ID, ProjectID                                 uuid.UUID
	SequenceID                                    int
	At                                            time.Time
	Author, Text, Type, Field, From, To, Position string
	Reactions                                     map[string]int
}

type attributedRow struct {
	DetailRow
	actor uuid.UUID
}

// ReadSection shares all use cases with the native endpoints except for
// the order of comments. All calls run serially in the enclosing snapshot.
func (m *Module) ReadSection(ctx context.Context, id uuid.UUID, section, after string, size int) ([]DetailRow, bool, error) {
	if !shared.ProjectScoped(ctx) || size < 1 || size > 10 {
		return nil, false, shared.ErrNotVisible
	}
	var cursor *string
	if after != "" {
		cursor = &after
	}
	var rows []attributedRow
	var more bool
	switch section {
	case "comments":
		page, err := m.work.latest.Execute(ctx, id, &size, cursor)
		if err != nil {
			return nil, false, err
		}
		more = page.NextCursor != ""
		for _, v := range page.Data {
			r := DetailRow{ID: v.ID, ProjectID: v.ProjectID, At: v.CreatedAt, Revision: v.UpdatedAt.UTC().Format(time.RFC3339Nano), Text: v.Text, Reactions: map[string]int{}}
			for _, emoji := range v.Reactions {
				r.Reactions[emoji.Reaction]++
			}
			rows = append(rows, attributedRow{r, v.ActorID})
		}
	case "versions":
		page, err := m.uc.ListDescriptionVersions.Execute(ctx, id, &size, cursor)
		if err != nil {
			return nil, false, err
		}
		more = page.NextCursor != ""
		for _, v := range page.Data {
			rows = append(rows, attributedRow{DetailRow{ID: v.ID, ProjectID: v.ProjectID, At: v.LastSavedAt, Text: v.Text}, v.OwnedByID})
		}
	case "activities":
		page, err := m.uc.ListIssueActivities.Execute(ctx, id, &size, cursor)
		if err != nil {
			return nil, false, err
		}
		more = page.NextCursor != ""
		for _, v := range page.Data {
			a := v.Activity
			r := DetailRow{ID: v.ID, ProjectID: v.ProjectID, At: v.CreatedAt, Type: string(a.Verb), Field: detailString(a.Field)}
			// Values on other rows may encode links, mentions, rich text
			// or historical identifiers without a current visible parent.
			switch r.Field {
			case "priority", "start_date", "target_date", "archived_at", "state", "name":
				r.From, r.To = detailString(a.OldValue), detailString(a.NewValue)
			}
			row := attributedRow{DetailRow: r}
			if v.ActorID != nil {
				row.actor = *v.ActorID
			}
			rows = append(rows, row)
		}
	default:
		// These native lists have no page or total of their own. Slice
		// their already authorized order, never the raw relationship rows.
		all, err := m.visibleRows(ctx, id, section)
		if err != nil {
			return nil, false, err
		}
		if cursor != nil {
			key, err := domain.ParseRowCursor(cursor)
			if err != nil {
				return nil, false, err
			}
			index := slices.IndexFunc(all, func(r attributedRow) bool { return r.ID == key.ID && r.At.Equal(key.At) })
			if index < 0 {
				return nil, false, shared.ErrNotVisible
			}
			all = all[index+1:]
		}
		more = len(all) > size
		rows = all[:min(size, len(all))]
	}
	var authors []uuid.UUID
	for _, r := range rows {
		if r.actor != uuid.Nil() && !slices.Contains(authors, r.actor) {
			authors = append(authors, r.actor)
		}
	}
	var names map[uuid.UUID]string
	if len(authors) > 0 {
		var err error
		names, err = m.work.profiles.DisplayNames(ctx, authors)
		if err != nil {
			return nil, false, err
		}
	}
	out := make([]DetailRow, len(rows))
	for n, row := range rows {
		position, err := shared.EncodeCursor(domain.RowCursor{At: row.At, ID: row.ID})
		if err != nil {
			return nil, false, err
		}
		row.Author, row.Position = names[row.actor], position
		out[n] = row.DetailRow
	}
	return out, more, nil
}

func detailString(v *string) string {
	if v != nil {
		return *v
	}
	return ""
}

func (m *Module) visibleRows(ctx context.Context, id uuid.UUID, section string) ([]attributedRow, error) {
	var rows []attributedRow
	switch section {
	case "relations":
		items, err := m.uc.ListIssueRelations.Execute(ctx, id)
		if err != nil {
			return nil, err
		}
		for _, r := range items {
			v := r.Issue
			rows = append(rows, attributedRow{DetailRow: DetailRow{ID: v.ID, ProjectID: v.ProjectID, SequenceID: v.SequenceID, Text: v.Name, Type: string(r.Type), RelationID: r.ID, At: r.CreatedAt}})
		}
	case "children":
		items, err := m.uc.ListSubIssues.Execute(ctx, id)
		if err != nil {
			return nil, err
		}
		for _, v := range items {
			rows = append(rows, attributedRow{DetailRow: DetailRow{ID: v.ID, ProjectID: v.ProjectID, SequenceID: v.SequenceID, Text: v.Name, At: v.CreatedAt}})
		}
	case "links":
		links, err := m.uc.ListIssueLinks.Execute(ctx, id)
		if err != nil {
			return nil, err
		}
		for _, v := range links {
			r := DetailRow{ID: v.ID, ProjectID: v.ProjectID, At: v.CreatedAt, Text: detailString(v.Title)}
			if u, err := url.Parse(v.URL); err == nil {
				r.Type = u.Hostname()
			}
			rows = append(rows, attributedRow{DetailRow: r})
		}
	case "reactions":
		reactions, err := m.uc.ListIssueReactions.Execute(ctx, id)
		if err != nil {
			return nil, err
		}
		for _, v := range reactions {
			rows = append(rows, attributedRow{DetailRow{ID: v.ID, ProjectID: v.ProjectID, At: v.CreatedAt, Type: v.Reaction}, v.ActorID})
		}
	default:
		return nil, shared.ErrNotVisible
	}
	return rows, nil
}
