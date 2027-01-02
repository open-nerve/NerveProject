package domain

import (
	"maps"
	"math"
	"slices"
	"strings"
)

func (b Branch) ResponseLimit() int {
	switch b.Right {
	case "R.issue", "R.versions", "B.get", "C.receipt", "C.key":
		return 16384
	}
	return 4096
}

func (b Branch) States() []string {
	out := []string{"ok", "needs_input", "failed"}
	if b.Confirmation != Read || slices.Contains(b.Effects, "receipt") {
		out = append(out, "unchanged", "prepared", "previewed", "approval_required", "pending", "partial", "unknown")
	}
	return out
}

// ValidInput checks decoded JSON, only after projecting the exact target.
// Commands still validate values, references and effects after resolution.
func (b Branch) ValidInput(in map[string]any) bool {
	if !b.Accepts(slices.Collect(maps.Keys(in))) {
		return false
	}
	for k, v := range in {
		if !b.Input[k].valid(v) {
			return false
		}
	}
	switch b.Right {
	case "R.files":
		return (in["parent"] != nil) != (in["file"] != nil) && (in["cursor"] == nil || in["parent"] != nil)
	case "N.mark_all":
		return in["explicit_all"] == true
	case "J.create_workflow", "J.update_workflow", "J.default", "J.delete_workflow":
		switch in["kind"] {
		case "state":
			return in["parent"] == nil && (b.Right != "J.create_workflow" || in["group"] != nil)
		case "label":
			return b.Right != "J.default" && in["group"] == nil && in["description"] == nil
		default:
			return false
		}
	case "P.update_module":
		changes, _ := in["changes"].(map[string]any)
		return changes["members"] == nil || in["revision"] != nil
	case "M.invite":
		rows, _ := in["addresses"].([]any)
		return len(rows) > 0 && len(rows) <= 20
	case "W.batch":
		issues, ok := in["issues"].([]any)
		return ok && len(issues) >= 2 && len(issues) <= 20
	case "W.children", "W.attach_children", "W.relate":
		for _, key := range []string{"new_children", "existing_children", "targets"} {
			if items, ok := in[key].([]any); ok {
				return len(items) <= 20
			}
		}
		return false
	case "W.update":
		return validPatchRevision(in["changes"], in["revision"])
	case "T.accept":
		return validPatchRevision(in["after_accept"], in["revision"])
	case "J.create":
		// The project itself is the first business write.
		writes := 1
		setup, _ := in["setup"].(map[string]any)
		for _, entry := range setup {
			if rows, ok := entry.([]any); ok {
				writes += len(rows)
			} else {
				writes++
			}
		}
		return writes <= 20
	}
	return true
}

func validPatchRevision(patch, revision any) bool {
	if revision != nil {
		return patch != nil
	}
	changes, _ := patch.(map[string]any)
	for key := range changes {
		if strings.HasSuffix(key, "_replace") {
			return false
		}
	}
	clear, _ := changes["clear"].([]any)
	for _, item := range clear {
		name, _ := item.(string)
		if clearField(name) != name {
			return false
		}
	}
	return true
}

func (a Argument) valid(value any) bool {
	switch v := value.(type) {
	case string:
		if a.Kind == "values" && len(a.Options) > 0 {
			return slices.Contains(a.Options, v)
		}
		return (a.Kind == "string" || a.Kind == "values") && strings.TrimSpace(v) != "" || a.Kind == "enum" && slices.Contains(a.Options, v)
	case bool:
		return a.Kind == "boolean"
	case float64:
		return a.Kind == "integer" && math.Trunc(v) == v
	case []any:
		if a.Kind != "array" && a.Kind != "values" || len(v) == 0 && !a.AllowEmpty {
			return false
		}
		seen := map[string]bool{}
		for _, item := range v {
			if len(a.Fields) > 0 {
				row, ok := item.(map[string]any)
				if !ok || !a.validFields(row) {
					return false
				}
				continue
			}
			original, ok := item.(string)
			ref := strings.TrimSpace(original)
			if !ok || ref == "" || seen[ref] || len(a.Options) > 0 && !slices.Contains(a.Options, original) {
				return false
			}
			seen[ref] = true
		}
		return true
	case map[string]any:
		return a.Kind == "object" && a.validFields(v)
	}
	return false
}

func (a Argument) validFields(v map[string]any) bool {
	if len(v) == 0 {
		return false
	}
	for name, f := range a.Fields {
		if f.Required && v[name] == nil {
			return false
		}
	}
	for name, item := range v {
		if !a.Fields[name].valid(item) {
			return false
		}
	}
	return compatible(v, a.Fields)
}

func compatible(v map[string]any, fields map[string]Argument) bool {
	if v["description_append"] != nil && v["description_replace"] != nil || v["assignees"] != nil && v["unassigned"] != nil {
		return false
	}
	if v["due_shift_days"] != nil && v["due"] != nil {
		return false
	}
	clear, _ := v["clear"].([]any)
	seenClear := map[string]bool{}
	for _, k := range clear {
		name, ok := k.(string)
		field := clearField(name)
		if !ok || seenClear[name] || field == "" || fields[field].Kind == "" || v[field] != nil || name == "due" && v["due_shift_days"] != nil {
			return false
		}
		if field != name && (v[name+"_add"] != nil || v[name+"_remove"] != nil) {
			return false
		}
		seenClear[name] = true
	}
	for _, field := range []string{"assignees", "modules", "labels"} {
		seen := map[string]bool{}
		for _, suffix := range []string{"_add", "_remove", "_replace"} {
			list, _ := v[field+suffix].([]any)
			if len(list) > 0 && suffix == "_replace" && len(seen) > 0 {
				return false
			}
			for _, item := range list {
				ref, ok := item.(string)
				if !ok || seen[ref] {
					return false
				}
				seen[ref] = true
			}
		}
	}
	return true
}
