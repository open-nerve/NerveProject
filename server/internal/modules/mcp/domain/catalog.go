// Package domain describes the delegated tasks. Permission to attempt a task
// is an upper bound only. Each resource owner still makes its native decision.
package domain

import (
	"fmt"
	"maps"
	"slices"
	"strings"
)

type Catalog []Tool
type Choices map[string]bool

type Tool struct {
	Name          string
	Section       byte
	Phase         int
	Story         string
	Hint, English string
	// Primary ownership for coverage only. Never used for dispatch.
	Operations []string
	Branches   []Branch
}

type Confirmation uint8

const (
	Read Confirmation = iota
	Write
	Approve
	Reauthenticate
	Handoff
	SensitiveHandoff
)

// A branch names a single intention, including the target kind when different
// kinds have different rules. Native lists the checks to exercise, not an OR
// or AND expression over role names.
type Branch struct {
	Name, Right     string
	Confirmation    Confirmation
	Native, Effects []string
	// Requires are rights of independently callable commands used by every
	// execution. Selecting this branch cannot grant them.
	Requires []string
	// RestoreWithRoleChange is set only on the projected add-member branch.
	// A first addition or restoring the same role never needs set_role.
	RestoreWithRoleChange bool
	Input                 map[string]Argument
	Daily, Released       bool
}

type Argument struct {
	AllowEmpty bool
	Kind       string
	Required   bool
	Needs      string
	Requires   []string
	Options    []string
	// Arrays contain distinct string references unless Fields describes the
	// exact shape of each object, including its mandatory fields.
	Fields   map[string]Argument
	Expanded bool
}

const ContractVersion = 1

func (b Branch) Accepts(keys []string) bool {
	seen := make(map[string]bool, len(keys))
	for _, key := range keys {
		if _, ok := b.Input[key]; !ok || seen[key] {
			return false
		}
		seen[key] = true
	}
	for key, a := range b.Input {
		if a.Required && !seen[key] {
			return false
		}
	}
	if seen["assignees"] && seen["unassigned"] {
		return false
	}
	if b.Right == "R.files" && seen["file"] == seen["parent"] {
		return false
	}
	return true
}

// Choices enumerates the keys for recording an explicit decision. Only the
// projection of the released catalog enters a consent screen. Persist exact
// branch, argument and conditional-effect keys, never "all" or a role.
func (c Catalog) Choices() Choices {
	m := Choices{}
	for _, t := range c {
		for _, b := range t.Branches {
			m[b.Right] = true
			for _, k := range b.Requires {
				m[k] = true
			}
			for _, e := range b.Effects {
				if scopedEffect(e) {
					m[b.Right+"@"+e] = true
				}
			}
			for k, a := range b.Input {
				m.put(b.Right+":"+k, a)
			}
		}
	}
	return m
}

// A host-specific file permission is separate from standalone file access.
// A child command (create an issue or change a role) needs its actual grant.
func scopedEffect(e string) bool {
	return strings.Contains(e, ".") && e != "W.create" && e != "M.set_role"
}

func (m Choices) permits(keys ...string) bool {
	for _, key := range keys {
		if !m[key] {
			return false
		}
	}
	return true
}

// Project operates on a single target. Callers pass the intersection of the
// requested, originally consented and currently eligible keys. A new input
// has no key in an older grant. Never modify a cached definition in place.
func (c Catalog) Project(allowed Choices, daily bool) Catalog {
	allowed = maps.Clone(allowed)
	for _, tool := range c {
		for _, b := range tool.Branches {
			if !b.Released || daily && !b.Daily {
				delete(allowed, b.Right)
			}
		}
	}
	var out Catalog
	var writes bool
	for _, d := range c {
		t := d
		t.Branches = nil
		for _, b := range d.Branches {
			if !allowed[b.Right] || !allowed.permits(b.Requires...) {
				continue
			}
			if b.Right == "M.add" {
				b.RestoreWithRoleChange = allowed.permits("M.set_role", "M.set_role:action", "M.set_role:target", "M.set_role:person", "M.set_role:role")
			}
			b.Input = maps.Clone(b.Input)
			missing := false
			for _, e := range b.Effects {
				if scopedEffect(e) && !allowed[b.Right+"@"+e] {
					missing = true
				}
			}
			for k, a := range b.Input {
				p, ok := allowed.argument(b.Right+":"+k, a, daily)
				if !ok {
					if a.Required {
						missing = true
						break
					}
					delete(b.Input, k)
				} else {
					b.Input[k] = p
				}
			}
			narrowClear(&b)
			if !personalDependencies(&b, allowed) || !projectAdminDependencies(&b, allowed) {
				missing = true
			}
			if changes, found := b.Input["changes"]; found && changes.Required && len(changes.Fields) == 0 {
				missing = true
			}
			if !missing {
				t.Branches = append(t.Branches, b)
				writes = writes || b.Confirmation != Read && b.Right != "C.resume"
			}
		}
		if len(t.Branches) > 0 {
			out = append(out, t)
		}
	}
	if !writes {
		out = slices.DeleteFunc(out, func(t Tool) bool { return t.Name == "continue_operation" })
	}
	slices.SortFunc(out, func(a, b Tool) int { return strings.Compare(a.Name, b.Name) })
	return out
}

// Validate catches inconsistent registration before activation. It does not
// infer permission from membership of an administrative group.
func (c Catalog) Validate() error {
	names, rights := map[string]bool{}, map[string]bool{}
	for _, d := range c {
		if d.Name == "" || d.Story == "" || d.Hint == "" || d.English == "" || names[d.Name] || len(d.Branches) == 0 {
			return fmt.Errorf("%s: missing or duplicate definition", d.Name)
		}
		names[d.Name] = true
		variants := map[string]bool{}
		for _, b := range d.Branches {
			if b.Name == "" || b.Right == "" || variants[b.Name] || rights[b.Right] || len(b.Effects) == 0 || b.Confirmation > SensitiveHandoff {
				return fmt.Errorf("%s/%s: missing or duplicate intention %s", d.Name, b.Name, b.Right)
			}
			variants[b.Name], rights[b.Right] = true, true
			if len(b.Native) == 0 && !slices.Contains(b.Effects, "identity") && !slices.Contains(b.Effects, "receipt") {
				return fmt.Errorf("%s/%s: no authority", d.Name, b.Name)
			}
			for k, a := range b.Input {
				if k == "" || a.Kind == "" || a.Kind == "enum" && len(a.Options) == 0 {
					return fmt.Errorf("%s/%s: invalid field %s", d.Name, b.Name, k)
				}
			}
			if err := b.validateEffects(d.Name); err != nil {
				return err
			}
		}
	}
	return nil
}

func (b Branch) validateEffects(tool string) error {
	need := func(e string) bool { return slices.Contains(b.Effects, e) }
	if b.Confirmation >= Handoff && !need("session") {
		return fmt.Errorf("%s/%s: missing session", tool, b.Name)
	}
	if need("delete_files") && (!need("F.delete") || !need("X.file")) {
		return fmt.Errorf("%s/%s: missing file approval", tool, b.Name)
	}
	if need("move_files") && !need("F.transfer") {
		return fmt.Errorf("%s/%s: missing transfer", tool, b.Name)
	}
	if tool == "manage_members" && b.Name == "add" && (!need("restore_role") || !need("M.set_role")) {
		return fmt.Errorf("%s: missing restoration checks", tool)
	}
	if tool == "manage_workspace" && b.Name == "create" && !b.Input["organization_size"].Required {
		return fmt.Errorf("%s: organization_size required", tool)
	}
	if a, ok := b.Input["comment"]; ok && (a.Needs != "D.add" || b.Confirmation == Read) {
		return fmt.Errorf("%s: unguarded comment", tool)
	}
	return nil
}

func (m Choices) put(key string, a Argument) {
	m[key] = true
	for _, required := range a.Requires {
		m[required] = true
	}
	if a.Needs != "" {
		m[a.Needs] = true
	}
	for sub, f := range a.Fields {
		m.put(key+"."+sub, f)
	}
}

func (m Choices) argument(key string, a Argument, daily bool) (Argument, bool) {
	if !m[key] || daily && a.Expanded || a.Needs != "" && !m[a.Needs] || !m.permits(a.Requires...) {
		return Argument{}, false
	}
	if len(a.Fields) > 0 {
		p := map[string]Argument{}
		for sub, f := range a.Fields {
			item, ok := m.argument(key+"."+sub, f, daily)
			if ok {
				p[sub] = item
			} else if f.Required {
				return Argument{}, false
			}
		}
		a.Fields = p
		if len(p) == 0 {
			return Argument{}, false
		}
	}
	return a, true
}
