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
	q.Projects = nil
	for _, p := range q.unfiltered {
		if !p.Keys[b.Right] {
			continue
		}
		// Reproject the selected branch including required fields, conditional
		// permissions and limits nested within an object or array.
		if b.Right == "C.resume" {
			if p.Keys["C.resume:operation_ref"] && p.Keys["C.receipt"] {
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
