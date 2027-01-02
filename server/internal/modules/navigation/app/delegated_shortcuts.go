package app

import (
	"context"
	"slices"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/navigation/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

type ShortcutChange struct {
	Scope                  []uuid.UUID
	Workspace, Project, ID uuid.UUID
	Slug, Action, Kind     string
	Position               *float64
	Name                   *string
	Folder                 *uuid.UUID
}

func (c ShortcutChange) New() domain.NewFavorite {
	n := domain.NewFavorite{Kind: domain.FavoriteKind(c.Kind), Name: c.Name, ParentID: c.Folder, Sequence: c.Position}
	if c.Action == "add" {
		n.EntityID = &c.ID
	}
	return n
}
func (c ShortcutChange) Patch() domain.FavoritePatch {
	return domain.FavoritePatch{Name: c.Name, ParentID: c.Folder, SetParentID: c.Action == "move" && (c.Folder != nil || c.Position == nil), Sequence: c.Position}
}
func (l RecentVisitLocks) CheckRecording(ctx context.Context, c ShortcutChange, rows RecentVisitReader) (any, error) {
	actor, err := shared.RequireActor(ctx)
	if err != nil {
		return nil, err
	}
	kind := domain.RecentVisitKind(c.Kind)
	if err := domain.CheckRecentVisitKind(kind); err != nil {
		return nil, err
	}
	w, err := l.recording(ctx, actor, targetOf(kind, c.ID))
	if err != nil {
		return nil, err
	}
	if w.place.projectID != c.Project || w.place.workspaceID != c.Workspace {
		return nil, shared.ErrNotVisible
	}
	visits, err := rows.RecentVisits(ctx, actor.UserID, c.Workspace, nil)
	if err != nil {
		return nil, err
	}
	if !c.coversVisits(visits) {
		return nil, shared.ErrNotVisible
	}
	return visits, nil
}
func (l FavoriteLocks) CheckFavorite(ctx context.Context, c ShortcutChange) ([]domain.Favorite, bool, error) {
	actor, err := shared.RequireActor(ctx)
	if err != nil {
		return nil, false, err
	}
	var affected []domain.Favorite
	diff := true
	var current domain.Favorite
	switch c.Action {
	case "add", "folder":
		n, problems := domain.CheckNewFavorite(c.New())
		if len(problems) > 0 {
			return nil, false, shared.Invalid(problems...)
		}
		w, err := l.creation(ctx, actor, c.Slug, n)
		if err != nil {
			return nil, false, err
		}
		if w.workspaceID != c.Workspace {
			return nil, false, shared.ErrNotVisible
		}
		if w.target != nil {
			sight, err := l.targets.sight(ctx, actor, c.Workspace, []entity{*w.target})
			if err != nil {
				return nil, false, err
			}
			a, ok := sight.eligible(*w.target)
			if !ok || (a.projectID == nil) != (c.Project == uuid.Nil()) || a.projectID != nil && *a.projectID != c.Project {
				return nil, false, shared.ErrNotVisible
			}
		}
	case "move", "remove", "rename":
		_, f, err := l.own(ctx, actor, c.ID)
		if err != nil {
			return nil, false, err
		}
		if f.WorkspaceID != c.Workspace || (f.ProjectID == nil) != (c.Project == uuid.Nil()) || f.ProjectID != nil && *f.ProjectID != c.Project {
			return nil, false, shared.ErrNotVisible
		}
		current = f
		affected = append(affected, f)
		if c.Action != "remove" {
			patch, problems := domain.CheckFavoritePatch(c.Patch(), f.Kind)
			if len(problems) > 0 {
				return nil, false, shared.Invalid(problems...)
			}
			_, diff = patch.Apply(f)
		}
	default:
		return nil, false, shared.ErrNotVisible
	}
	rows, err := l.favorites.Favorites(ctx, actor.UserID, c.Workspace)
	if err != nil {
		return nil, false, err
	}
	folderFound := c.Folder == nil
	for _, f := range rows {
		switch {
		case c.Folder != nil && f.ID == *c.Folder && f.Kind == domain.FavoriteFolder:
			folderFound = true
			affected = append(affected, f)
		case c.Action == "remove" && current.Kind == domain.FavoriteFolder && f.ParentID != nil && *f.ParentID == c.ID:
			affected = append(affected, f)
		case c.Action == "add" && f.EntityID != nil && *f.EntityID == c.ID && string(f.Kind) == c.Kind:
			diff = false
			affected = append(affected, f)
		}
	}
	if !folderFound || !c.coversFavorites(affected) {
		return nil, false, shared.ErrNotVisible
	}
	return affected, diff, nil
}

// Check raw rows under the native lock. The visible list omits old targets
// in projects the user has left, but the native cascade and trim still hit them.
func (c ShortcutChange) coversFavorites(rows []domain.Favorite) bool {
	for _, row := range rows {
		if row.ProjectID != nil && !slices.Contains(c.Scope, *row.ProjectID) {
			return false
		}
	}
	return true
}
func (c ShortcutChange) coversVisits(rows []domain.RecentVisit) bool {
	for _, row := range rows {
		if !slices.Contains(c.Scope, row.ProjectID) {
			return false
		}
	}
	return true
}
