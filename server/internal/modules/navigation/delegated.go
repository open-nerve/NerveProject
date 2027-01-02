package navigation

import (
	"context"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/navigation/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/navigation/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

type SavedView = domain.View
type ViewChange = app.ViewChange
type ViewFilters = domain.Filters

func (m *Module) Views(ctx context.Context, slug string, project uuid.UUID) ([]SavedView, error) {
	if project != uuid.Nil() {
		return m.uc.ListProjectViews.Execute(ctx, project)
	}
	return m.uc.ListWorkspaceViews.Execute(ctx, slug)
}
func (m *Module) View(ctx context.Context, id uuid.UUID) (SavedView, error) {
	return m.uc.GetView.Execute(ctx, id)
}
func (m *Module) CheckView(ctx context.Context, c ViewChange) (SavedView, bool, error) {
	return m.viewWrites.CheckView(ctx, c)
}
func (m *Module) ChangeView(ctx context.Context, c ViewChange) (uuid.UUID, error) {
	var out SavedView
	var err error
	switch c.Action {
	case "create":
		if c.Project == uuid.Nil() {
			out, err = m.uc.CreateWorkspaceView.Execute(ctx, c.Slug, c.Create)
		} else {
			out, err = m.uc.CreateProjectView.Execute(ctx, c.Project, c.Create)
		}
	case "update":
		out, err = m.uc.UpdateView.Execute(ctx, c.ID, c.Patch)
	case "delete":
		return c.ID, m.uc.DeleteView.Execute(ctx, c.ID)
	default:
		return uuid.Nil(), shared.ErrNotVisible
	}
	return out.ID, err
}

type NamedFavorite = app.NamedFavorite
type ShownRecentVisit = app.ShownRecentVisit
type ShortcutChange = app.ShortcutChange

type ShortcutFacts struct {
	Changed    bool
	Rows       any
	FolderName string
	Count      int
}

func (m *Module) CheckShortcut(ctx context.Context, c ShortcutChange) (ShortcutFacts, error) {
	if c.Action == "record" {
		rows, err := m.recentLocks.CheckRecording(ctx, c, m.visitRows)
		return ShortcutFacts{Changed: true, Rows: rows, Count: 1}, err
	}
	rows, changed, err := m.favoriteLocks.CheckFavorite(ctx, c)
	result := ShortcutFacts{Rows: rows, Changed: changed, Count: 1}
	if c.Action == "remove" && len(rows) > 0 && rows[0].Kind == domain.FavoriteFolder {
		result.FolderName, result.Count = rows[0].Name, len(rows)
	}
	return result, err
}
func (m *Module) Favorites(ctx context.Context, slug string) ([]NamedFavorite, error) {
	return m.uc.ListFavorites.Execute(ctx, slug)
}
func (m *Module) Recent(ctx context.Context, slug string) ([]ShownRecentVisit, error) {
	return m.uc.ListRecentVisits.Execute(ctx, slug, nil)
}
func (m *Module) ChangeShortcut(ctx context.Context, c ShortcutChange) (uuid.UUID, bool, error) {
	switch c.Action {
	case "record":
		return c.ID, true, m.uc.RecordRecentVisit.Execute(ctx, domain.RecentVisitKind(c.Kind), c.ID)
	case "add", "folder":
		in := c.New()
		row, changed, err := m.uc.CreateFavorite.Execute(ctx, c.Slug, in)
		return row.Favorite.ID, changed, err
	case "move", "rename":
		patch := c.Patch()
		before, err := m.Favorites(ctx, c.Slug)
		if err != nil {
			return c.ID, false, err
		}
		row, err := m.uc.UpdateFavorite.Execute(ctx, c.ID, patch)
		if err != nil {
			return c.ID, false, err
		}
		for _, old := range before {
			if old.Favorite.ID == c.ID {
				_, changed := patch.Apply(old.Favorite)
				return row.Favorite.ID, changed, nil
			}
		}
		return c.ID, false, shared.ErrNotVisible
	case "remove":
		return c.ID, true, m.uc.DeleteFavorite.Execute(ctx, c.ID)
	default:
		return c.ID, false, shared.ErrNotVisible
	}
}
