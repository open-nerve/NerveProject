package app

import (
	"context"
	"slices"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/mcp/domain"
)

// The issue write resolver sees all undeleted planning targets, including
// archived ones. Never use that directory to display names or issue choices.
// Use the same project, membership, feature and list checks as plan_overview.
func (q Query) visiblePlans(ctx context.Context, dir PeoplePort, p Project, kind string) ([]ProjectTerm, error) {
	right := "R." + kind
	if (kind != "cycle" && kind != "module") || !p.Keys[right] || !p.Keys[right+":project"] || !p.Keys[right+":kind"] {
		return nil, nil
	}
	ctx = q.Scoped(ctx, right)
	settings, err := dir.Settings(ctx, p.ID)
	if err != nil {
		_, failure := q.detailFailure(err)
		return nil, failure
	}
	if !settings.Member || settings.Archived {
		return nil, nil
	}
	var out []ProjectTerm
	for _, archived := range []bool{false, true} {
		section := "active_" + kind + "s"
		if archived {
			if !p.Keys[right+":archived"] {
				continue
			}
			section = "archived_" + kind + "s"
		} else if kind == "cycle" && !settings.Cycles || kind == "module" && !settings.Modules {
			continue
		}
		terms, err := dir.Dictionary(ctx, p.ID, section)
		if err != nil {
			if _, failure := q.detailFailure(err); failure != nil {
				return nil, failure
			}
			continue
		}
		for _, term := range terms {
			term.Archived = archived
			out = append(out, term)
		}
	}
	return out, nil
}

// Cache only within the planning snapshot and keep this projection separate
// from the complete dictionary used for exact native write validation.
func (b *issueBuilder) visiblePlans(ctx context.Context, p Project, kind string) []ProjectTerm {
	key := termKey{p.ID, "visible/" + kind}
	if rows, ok := b.terms[key]; ok {
		return rows
	}
	rows, err := b.q.visiblePlans(ctx, b.directory, p, kind)
	if err != nil {
		b.failure(err)
		return nil
	}
	b.terms[key] = rows
	return rows
}

// Bind the approval to the actual list permission used for each visible name.
// An unrelated archive permission must not invalidate an active-only review.
func (b *issueBuilder) planLabels(ctx context.Context, p Project, kind string, ids []uuid.UUID, limits domain.Choices) map[uuid.UUID]string {
	values := map[uuid.UUID]string{}
	right := "R." + kind
	for _, term := range b.visiblePlans(ctx, p, kind) {
		if term.Name == "" || !slices.Contains(ids, term.ID) {
			continue
		}
		limits[right], limits[right+":project"], limits[right+":kind"] = true, true, true
		if term.Archived {
			limits[right+":archived"] = true
		}
		values[term.ID] = shortName(term.Name)
	}
	return values
}
