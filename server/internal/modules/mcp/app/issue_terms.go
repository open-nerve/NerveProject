package app

import (
	"context"
	"encoding/json"
	"fmt"
	"slices"
	"strings"
	"uuid"
)

// User-authored content remains quoted data in the sealed review. Do not
// copy opaque references, IDs, or arbitrary credentials into approval text.
func describeInput(m object) string {
	cleaned := map[string]any{}
	for k, v := range m {
		switch k {
		case "request_key", "preview", "project", "parent":
			continue
		}
		cleaned[k] = v
	}
	raw, _ := json.Marshal(cleaned)
	return string(raw)
}

func (b *issueBuilder) resolveList(ctx context.Context, p Project, kind string, values []string) []uuid.UUID {
	var out []uuid.UUID
	for _, raw := range values {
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
			b.reject(Missing())
			return nil
		}
		if slices.Contains(out, id) {
			b.reject(Invalid("duplicate_target", "同一对象被指定了多次，请保留一项。"))
			return nil
		}
		out = append(out, id)
	}
	return out
}

func (b *issueBuilder) person(ctx context.Context, p Project, kind, raw string) uuid.UUID {
	if !p.Keys[map[string]string{"assign": "W.assign", "mention": "D.mention"}[kind]] {
		b.reject(Missing())
		return uuid.Nil()
	}
	q := b.q
	q.Tool = "find_people"
	q.Args = object{"query": raw}
	a, err := findPeople(ctx, q, b.directory, p, kind)
	if err != nil {
		b.failure(err)
		return uuid.Nil()
	}
	choices, _ := a.Data["candidates"].([]object)
	if a.Status != "ok" || len(choices) != 1 {
		for _, c := range choices {
			if n, ok := c["next"].(Next); ok {
				if _, valid := q.Match(n.Tool, n.Arguments); !valid {
					delete(c, "next")
				}
			}
		}
		b.reject(a)
		return uuid.Nil()
	}
	_, id, ok := q.Resolve(kind, arg(choices[0], "ref"))
	if !ok {
		b.reject(Missing())
		return uuid.Nil()
	}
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
			b.reject(Missing())
			return uuid.Nil()
		}
		selected = id
	}
	var choices []object
	var result uuid.UUID
	count := 0
	for _, t := range b.dictionary(ctx, p, kind) {
		if selected != uuid.Nil() && selected != t.ID || selected == uuid.Nil() && !strings.EqualFold(t.Name, raw) && (kind != "state" || !strings.EqualFold(t.Group, raw)) {
			continue
		}
		count++
		result = t.ID
		if len(choices) < 5 {
			choices = append(choices, object{"name": shortName(t.Name), "group": t.Group, "ref": b.q.Ref(kind, p.ID, t.ID)})
		}
	}
	if count == 1 {
		return result
	}
	if count == 0 {
		b.reject(Invalid("unknown_"+kind, "请核对项目中可用的 "+kind+" 名称或使用最新候选引用。"))
		return uuid.Nil()
	}
	a := Invalid("ambiguous_"+kind, fmt.Sprintf("%s 有 %d 个匹配项。请用户选定后用候选 ref 替换原值。", kind, count))
	a.Data = object{"project": p.Identifier, "candidates": choices}
	a.Truncated = count > len(choices)
	b.reject(a)
	return uuid.Nil()
}
