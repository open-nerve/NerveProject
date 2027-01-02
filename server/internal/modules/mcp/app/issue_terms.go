package app

import (
	"context"
	"fmt"
	"slices"
	"strconv"
	"strings"
	"uuid"
)

func (b *issueBuilder) resolveList(ctx context.Context, p Project, kind, field string, values []string) []uuid.UUID {
	var out []uuid.UUID
	for index, raw := range values {
		if b.blocked() {
			return nil
		}
		var id uuid.UUID
		if kind == "assign" || kind == "mention" {
			id = b.person(ctx, p, kind, raw)
		} else {
			id = b.term(ctx, p, kind, raw)
		}
		if id == uuid.Nil() {
			b.reject(b.q.Missing())
			b.guideChoice(field, index)
			return nil
		}
		if slices.Contains(out, id) {
			b.reject(Invalid("duplicate_target", b.q.Text("同一对象被指定了多次，请保留一项。", "The same item was specified more than once. Keep one entry.")))
			return nil
		}
		out = append(out, id)
	}
	return out
}

func (b *issueBuilder) person(ctx context.Context, p Project, kind, raw string) uuid.UUID {
	read := "R." + kind
	if !p.Keys[map[string]string{"assign": "W.assign", "mention": "D.mention"}[kind]] || !b.projectedReads(p)[read] {
		b.reject(b.q.Missing())
		return uuid.Nil()
	}
	q := b.q
	q.Tool = "find_people"
	q.Args = object{"query": raw}
	a, err := findPeople(q.Scoped(ctx, read), q, b.directory, p, kind)
	if err != nil {
		b.failure(err)
		return uuid.Nil()
	}
	choices, _ := a.Data["candidates"].([]object)
	if a.Status != "ok" || len(choices) != 1 {
		// A write needs a reference at the original field, not a new lookup.
		for _, c := range choices {
			delete(c, "next")
		}
		b.reject(a)
		return uuid.Nil()
	}
	_, id, ok := q.Resolve(kind, arg(choices[0], "ref"))
	if !ok {
		b.reject(b.q.Missing())
		return uuid.Nil()
	}
	k := termKey{p.ID, kind}
	if b.labels[k] == nil {
		b.labels[k] = map[uuid.UUID]string{}
	}
	b.labels[k][id] = arg(choices[0], "name")
	return id
}
func (b *issueBuilder) dictionary(ctx context.Context, p Project, kind string) []ProjectTerm {
	k := termKey{p.ID, kind}
	if terms, ok := b.terms[k]; ok {
		return terms
	}
	terms, err := b.directory.Dictionary(ctx, p.ID, kind+"s")
	if err != nil {
		b.failure(err)
		return nil
	}
	b.terms[k] = terms
	return terms
}
func (b *issueBuilder) term(ctx context.Context, p Project, kind, raw string) uuid.UUID {
	if b.blocked() || raw == "" {
		return uuid.Nil()
	}
	var selected uuid.UUID
	if strings.HasPrefix(raw, "ref_") {
		parent, id, ok := b.q.Resolve(kind, raw)
		if !ok || parent != p.ID || id == uuid.Nil() {
			b.reject(b.q.Missing())
			return uuid.Nil()
		}
		selected = id
	}
	plan := kind == "cycle" || kind == "module"
	show := !plan && b.projectedReads(p)["R."+kind+"s"]
	var choices []object
	var result uuid.UUID
	count := 0
	for _, t := range b.dictionary(ctx, p, kind) {
		group := show && kind == "state" && strings.EqualFold(t.Group, raw)
		if selected != uuid.Nil() && selected != t.ID || selected == uuid.Nil() && !strings.EqualFold(t.Name, raw) && !group {
			continue
		}
		count++
		result = t.ID
		if show && len(choices) < 5 {
			choices = append(choices, object{"name": shortName(t.Name), "group": t.Group, "ref": b.q.Ref(kind, p.ID, t.ID)})
		}
	}
	if count == 1 {
		return result
	}
	// Do not guess when the global match is ambiguous but only one row
	// is readable. Hidden matches never contribute to the count or page.
	if plan && count > 1 {
		count = 0
		for _, item := range b.visiblePlans(ctx, p, kind) {
			if !strings.EqualFold(item.Name, raw) {
				continue
			}
			count++
			if len(choices) < 5 {
				row := object{"name": shortName(item.Name), "ref": b.q.Ref(kind, p.ID, item.ID)}
				if item.Archived {
					row["archived"] = true
				}
				choices = append(choices, row)
			}
		}
		show = count > 1
	}
	if !show {
		b.reject(Invalid("unknown_"+kind, b.q.Text(
			"请用户提供该项目中唯一且准确的名称。选择候选项需相应读取权限。",
			"Ask the user for an exact unique name in this project. Selecting a candidate requires the corresponding read permission.",
		)))
		return uuid.Nil()
	}
	if count == 0 {
		b.reject(Invalid("unknown_"+kind, b.q.Text("请核对项目中可用的 ", "Check the project's available ")+kind+b.q.Text(" 名称或使用最新候选引用。", " names or use a fresh candidate reference.")))
		return uuid.Nil()
	}
	a := Invalid("ambiguous_"+kind, fmt.Sprintf(b.q.Text(
		"%s 有 %d 个匹配项。请用户选定后用候选 ref 替换原值。",
		"%s has %d matches. Ask the user to choose, then replace the original value with that candidate's ref.",
	), kind, count))
	a.Data = object{"project": p.Identifier, "candidates": choices}
	a.Truncated = count > len(choices)
	b.reject(a)
	return uuid.Nil()
}

// The same text is shown in a preview and on the approval page. Keep the
// step delimiters distinct from user content, including bidi controls, and
// never interpret a client-supplied description as a server decision.
func reviewText(raw string) string {
	return strings.ReplaceAll(strconv.Quote(raw), "·", "\\u00b7")
}

// A default or a removed assignee can be absent from the user-supplied
// fields. Select eligible members first, just as find_people does. Never
// look up an unrestricted ID in the workspace directory.
func (b *issueBuilder) reviewPeople(ctx context.Context, p Project, kind string, ids []uuid.UUID) map[uuid.UUID]string {
	k := termKey{p.ID, kind}
	if b.labels[k] == nil {
		b.labels[k] = map[uuid.UUID]string{}
	}
	got := b.labels[k]
	var unknown []uuid.UUID
	for _, id := range ids {
		if _, seen := got[id]; !seen {
			unknown = append(unknown, id)
			got[id] = ""
		}
	}
	if len(unknown) == 0 {
		return got
	}
	members, err := b.directory.Members(ctx, p.ID, kind)
	if err != nil {
		b.failure(err)
		return nil
	}
	var eligible []uuid.UUID
	for _, m := range members {
		if (kind != "assign" || m.Assignable) && slices.Contains(unknown, m.Account) {
			eligible = append(eligible, m.Account)
		}
	}
	if len(eligible) > 0 {
		profiles, err := b.directory.Names(ctx, eligible)
		if err != nil {
			b.failure(err)
			return nil
		}
		for _, id := range eligible {
			got[id] = shortName(personName(profiles[id]))
		}
	}
	return got
}

func (b *issueBuilder) reviewTerms(ctx context.Context, p Project, kind string) map[uuid.UUID]string {
	k := termKey{p.ID, kind}
	if b.labels[k] == nil {
		b.labels[k] = map[uuid.UUID]string{}
		for _, term := range b.dictionary(ctx, p, kind) {
			b.labels[k][term.ID] = shortName(term.Name)
		}
	}
	return b.labels[k]
}

// A parent being removed may have become invisible under OwnOnly. Do not
// resolve it through a wider scope or include even its ID in a summary.
func (b *issueBuilder) priorParent(ctx context.Context, p Project, id uuid.UUID) string {
	if key := b.issueKeys[id]; key != "" {
		return key
	}
	_, key, err := b.read.loadDetail(b.read.Scoped(ctx, "R.issue"), b.details, DetailTarget{Project: p.ID, ID: id}, false)
	if err != nil {
		if _, failure := b.q.detailFailure(err); failure != nil {
			b.failure(err)
		}
		return ""
	}
	return key
}
