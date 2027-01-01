package app

import "github.com/open-nerve/NerveProject/server/internal/modules/mcp/domain"

// Bind first recovers the original intention of a continuation. A directory
// is the union of possible actions. No particular target inherits that union.
func (q Query) Bind() (Query, domain.Branch, bool) {
	b, ok := q.Match(q.Tool, q.Args)
	if !ok {
		return Query{}, b, false
	}
	args := q.Args
	if raw, has := args["cursor"].(string); has && q.Tool == "find_issues" {
		var saved FindRequest
		if !q.Resume("issue-list", raw, &saved) {
			return Query{}, b, false
		}
		args = saved.Input
		b, ok = q.Match(q.Tool, args)
		if !ok || b.Right != saved.Right {
			return Query{}, b, false
		}
	}
	q.Right = b.Right
	q.unfiltered = q.Projects
	if domain.WorkspaceAction(q.Right, args) {
		if !q.AllProjects || !q.WorkspaceKeys[q.Right] {
			return Query{}, b, false
		}
		projected := domain.Catalog{{Name: q.Tool, Branches: []domain.Branch{b}}}.Project(q.WorkspaceKeys, false)
		return q, b, len(projected) == 1 && projected[0].Branches[0].ValidInput(args)
	}
	if (b.Right == "M.add" || b.Right == "M.directory") && !q.AllProjects {
		return Query{}, b, false
	}
	if q.WorkspaceKeys[b.Right] && (b.Right == "C.resume" || b.Right == "C.receipt" || b.Right == "C.key" || b.Right == "C.context" || b.Right == "C.time" || b.Right == "C.projects") {
		if b.Right == "C.resume" {
			if q.WorkspaceKeys["C.resume:operation_ref"] && q.WorkspaceKeys["C.receipt"] && q.WorkspaceKeys["C.receipt:operation_ref"] {
				return q, b, true
			}
		} else if projected := (domain.Catalog{{Name: q.Tool, Branches: []domain.Branch{b}}}).Project(q.WorkspaceKeys, false); len(projected) > 0 && projected[0].Branches[0].ValidInput(args) {
			return q, b, true
		}
	}
	q.Projects = nil
	for _, p := range q.unfiltered {
		if !p.Keys[b.Right] {
			continue
		}
		// Reproject the selected branch including required fields, conditional
		// permissions and limits nested within an object or array.
		if b.Right == "C.resume" {
			if p.Keys["C.resume:operation_ref"] && p.Keys["C.receipt"] && p.Keys["C.receipt:operation_ref"] {
				q.Projects = append(q.Projects, p)
			}
			continue
		}
		projected := domain.Catalog{{Name: q.Tool, Branches: []domain.Branch{b}}}.Project(p.Keys, false)
		if len(projected) == 0 {
			continue
		}
		local := projected[0].Branches[0]
		if !local.ValidInput(args) || q.Args["cursor"] != nil && local.Input["cursor"].Kind == "" {
			continue
		}
		q.Projects = append(q.Projects, p)
	}
	return q, b, len(q.Projects) > 0
}
