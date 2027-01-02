package app

import (
	"strconv"
	"uuid"
)

type ShortcutChange struct {
	Scope                  []uuid.UUID
	Workspace, Project, ID uuid.UUID
	Slug, Action, Kind     string
	Position               *float64
	Name                   *string
	Folder                 *uuid.UUID
}

func (q Query) ShortcutInput() (ShortcutChange, string, Answer) {
	c := ShortcutChange{Workspace: q.Workspace, Slug: q.Slug, Action: arg(q.Args, "action"), Name: optionalString(q.Args, "name")}
	if raw, ok := q.Args["position"]; ok {
		switch n := raw.(type) {
		case float64:
			c.Position = &n
		case string:
			pos, err := strconv.ParseInt(n, 10, 32)
			if err != nil {
				return c, "", Invalid("invalid_position", q.Text("请传入整数排序值。", "Provide an integer sort value."))
			}
			v := float64(pos)
			c.Position = &v
		default:
			return c, "", q.Missing()
		}
	}
	if parent := arg(q.Args, "folder"); parent != "" {
		project, id, ok := q.Resolve("favorite", parent)
		if !ok || project != uuid.Nil() || !q.CoversPersonal(q.Right) {
			return c, "", q.Missing()
		}
		c.Folder = &id
	}
	note := q.Text("更新本人收藏", "Update my favorites")
	switch c.Action {
	case "record", "add", "move", "rename", "remove":
		kinds := []string{"favorite"}
		if c.Action == "add" {
			kinds = []string{"project", "cycle", "module", "view"}
		}
		if c.Action == "record" {
			kinds = []string{"project", "issue"}
		}
		for _, k := range kinds {
			p, id, ok := q.Resolve(k, arg(q.Args, "target"))
			if ok && id != uuid.Nil() {
				c.Project, c.ID, c.Kind = p, id, k
				break
			}
		}
		if c.Kind == "" {
			return c, "", q.Missing()
		}
	case "folder":
		c.Kind = "folder"
	default:
		return c, "", q.Missing()
	}
	for _, p := range q.Allowed(q.Right) {
		c.Scope = append(c.Scope, p.ID)
	}
	whole := c.Action == "record" || c.Project == uuid.Nil()
	if whole && !q.CoversPersonal(q.Right) {
		return c, "", q.Missing()
	}
	if c.Action == "record" || c.Action == "remove" && c.Project == uuid.Nil() {
		if c.Action == "record" {
			note = q.Text("仅按此次请求记录访问。工作区只保留最近 20 条记录，超出部分会删除。", "Record this visit only as requested. The workspace keeps the latest 20 visits and removes older ones.")
		} else {
			note = q.Text("删除本人收藏。若为文件夹，同时删除其中的全部收藏，保留原业务对象。", "Remove my favorite. For a folder, also remove all favorites inside it. The original items remain.")
		}
	}
	if c.Action == "remove" && c.Project != uuid.Nil() {
		note = q.Text("仅删除本人收藏，原业务对象保留。", "Remove only my favorite. The original item remains.")
	}
	if c.Name != nil {
		note += q.Text(" 名称为 ", " Name: ") + reviewText(*c.Name)
	}
	return c, note, Answer{}
}

// Apply the same scope to workspace-level metadata and to the native
// operation. A projected branch can exist on only part of the directory.
func (q Query) CoversPersonal(right string) bool {
	projects := q.FullProjects()
	if !q.AllProjects || len(projects) == 0 || len(q.Projects) != len(projects) {
		return false
	}
	for _, p := range projects {
		if !p.Keys[right] || right == "N.remove" && !p.Keys["X.favorite"] || p.OwnOnly && (right == "N.record" || right == "N.remove") {
			return false
		}
	}
	return true
}
