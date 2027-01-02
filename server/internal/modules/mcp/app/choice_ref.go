package app

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"maps"
	"slices"
	"strings"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/mcp/domain"
)

// The database only sees an opaque payload and its lifetime. This is pending
// input, never an operation, approval, idempotency reservation or receipt.
type ChoiceStore interface {
	SaveChoice(context.Context, uuid.UUID, []byte, time.Time, time.Time) error
	ConsumeChoice(context.Context, uuid.UUID, time.Time) ([]byte, error)
}

type choiceSlot struct {
	Container, Field string
	Child, Index     int
}

type pendingChoice struct {
	Args     object
	Slot     choiceSlot
	Refs     []string
	Deadline time.Time
}

func (s choiceSlot) fill(args object, ref string) bool {
	target := args
	switch s.Container {
	case "new_children":
		children := list(args[s.Container])
		if s.Child < 0 || s.Child >= len(children) {
			return false
		}
		target, _ = children[s.Child].(object)
	case "changes", "fields", "after_accept":
		target, _ = args[s.Container].(object)
	case "":
	default:
		return false
	}
	if ref == "" || target == nil {
		return false
	}
	if s.Index == -1 {
		if arg(target, s.Field) == "" {
			return false
		}
		target[s.Field] = ref
		return true
	}
	values := list(target[s.Field])
	if s.Index < 0 || s.Index >= len(values) {
		return false
	}
	if _, ok := values[s.Index].(string); !ok {
		return false
	}
	values[s.Index] = ref
	return true
}

// Only branches that resolve a visible term, assignee or mention can offer
// a choice. In particular, a read-only branch on a mixed tool cannot.
func offersChoice(b domain.Branch) bool {
	return supportsChoice(b, nil)
}

// A nil read set checks only the shape of the command. Published cards
// also require a corresponding lookup in the same project.
func supportsChoice(b domain.Branch, reads domain.Choices) bool {
	fields := b.Input
	switch b.Right {
	case "W.create", "W.submit", "D.add":
	case "W.update", "W.batch", "W.edit_intake", "B.update":
		fields = fields["changes"].Fields
	case "W.children":
		fields = fields["new_children"].Fields
	case "T.accept":
		fields = fields["after_accept"].Fields
	case "B.create":
		fields = fields["fields"].Fields
		if reads != nil && b.Input["project"].Kind == "" && fields["project"].Kind == "" {
			return false // A workspace draft cannot resolve project terms.
		}
	default:
		return false
	}
	for name := range fields {
		var right string
		switch name {
		case "state":
			right = "R.states"
		case "cycle":
			right = "R.cycle"
		case "mentions":
			right = "R.mention"
		case "assignees", "assignees_add", "assignees_remove", "assignees_replace":
			right = "R.assign"
		case "labels", "labels_add", "labels_remove", "labels_replace":
			right = "R.labels"
		case "modules", "modules_add", "modules_remove", "modules_replace":
			right = "R.module"
		default:
			continue
		}
		if reads == nil || reads[right] {
			return true
		}
	}
	return false
}

// Use the full effective directory for lookups (including daily-mode
// restrictions), even if a read tool is on a different page. Reproject
// both sides together before combining results from different projects.
func (q Query) choiceTools(page domain.Catalog) map[string]bool {
	var catalog domain.Catalog
	for _, tool := range page {
		if slices.ContainsFunc(tool.Branches, offersChoice) {
			catalog = append(catalog, tool)
		}
	}
	pending := len(catalog)
	if pending == 0 {
		return nil
	}
	for _, tool := range q.Catalog {
		switch tool.Name {
		case "get_project", "find_people", "plan_overview":
			catalog = append(catalog, tool)
		}
	}
	enabled := map[string]bool{}
	for _, p := range q.Projects {
		local := catalog.Project(p.Keys, false)
		reads := domain.Choices{}
		for _, tool := range local {
			for _, b := range tool.Branches {
				if b.Confirmation == domain.Read {
					reads[b.Right] = true
				}
			}
		}
		for _, tool := range local {
			for _, b := range tool.Branches {
				if supportsChoice(b, reads) {
					enabled[tool.Name] = true
					break
				}
			}
		}
		if len(enabled) == pending {
			break
		}
	}
	return enabled
}

func withChoiceInput(enabled bool, schema object) object {
	if !enabled {
		return schema
	}
	// Keep the original properties and conditional constraints exactly once.
	// Each original multi-branch variant already excludes extra properties.
	schemaAt(schema, "properties")["choice_ref"] = object{
		"type": "string", "pattern": "^ch_[A-Za-z0-9_-]+$",
		"description": "用户选定后，仅传该行的 choice_ref（五分钟内一次）。",
	}
	variants, _ := schema["anyOf"].([]object)
	if len(variants) == 0 {
		normal := object{"not": object{"required": []string{"choice_ref"}}}
		if required, ok := schema["required"]; ok {
			normal["required"] = required
		}
		variants = []object{normal}
	}
	delete(schema, "required")
	schema["anyOf"] = append(variants, object{"required": []string{"choice_ref"}, "maxProperties": 1})
	return schema
}

// The same scope is used before and after Bind: associated(..., true)
// includes the full directory, membership generations and effective rights.
func (q Query) choiceKind(right string) string {
	return "issue-choice/v1/" + q.Tool + "/" + right
}

func (q Query) choiceBranch() (domain.Branch, bool) {
	for _, t := range q.Catalog {
		if t.Name == q.Tool {
			for _, b := range t.Branches {
				if b.Right == q.Right && offersChoice(b) {
					return b, true
				}
			}
		}
	}
	return domain.Branch{}, false
}

// OfferChoices runs after the planning snapshot closes. Inline continuations
// remain stateless. A second ambiguity cannot extend the first deadline.
func (q Query) OfferChoices(ctx context.Context, store ChoiceStore, a *Answer) error {
	if a.choice == nil || q.Box == nil || a.Status != "needs_input" || a.Written || a.Next != nil {
		return nil
	}
	b, ok := q.choiceBranch()
	rows, _ := a.Data["candidates"].([]object)
	if !ok || len(rows) < 2 || len(rows) > 5 {
		return nil
	}
	deadline := q.Now.Add(5 * time.Minute)
	for _, d := range []time.Time{q.GrantExpiresAt, q.choiceDeadline} {
		if !d.IsZero() && d.Before(deadline) {
			deadline = d
		}
	}
	deadline = deadline.Truncate(time.Second)
	if !deadline.After(q.Now) {
		return nil
	}

	id := uuid.NewV7()
	kind := q.choiceKind(q.Right)
	body := pendingChoice{Args: q.Args, Slot: *a.choice, Deadline: deadline}
	options := make([]object, len(rows))
	for i, row := range rows {
		ref := arg(row, "ref")
		if row["next"] != nil || ref == "" {
			return nil
		}
		body.Refs = append(body.Refs, ref)
		token := q.encodeUntil(kind, append(id[:], byte(i)), true, deadline)
		if token == "" {
			return nil
		}
		options[i] = maps.Clone(row)
		options[i]["next"] = Next{Tool: q.Tool, Arguments: object{"choice_ref": "ch_" + token}}
	}
	out := *a
	out.Data = maps.Clone(a.Data)
	out.Data["candidates"] = options
	out.Data["choice_expires_at"] = deadline.UTC().Format(time.RFC3339)
	out.Summary = q.Text("尚未执行。请用户明确选择，不能自行决定。到期前仅调用所选行的 next 一次，保留原参数和审批要求。",
		"Nothing executed. Ask the user to choose. Call only the selected row's next once before expiry. Original inputs and approval rules still apply.")
	if q.Args["preview"] == true {
		out.Summary += q.Text("本次只预览。", " This is a preview only.")
	} else if q.Args["request_key"] != nil {
		out.Summary += q.Text("原请求带键，普通写入可能立即提交。", " The original request has a key. Ordinary writes may commit immediately.")
	}
	if a.Truncated {
		out.Summary += q.Text("候选不全，必要时请用户补全名称。", " More matches exist. Ask for a more specific name if needed.")
	}
	if _, _, err := q.Render(out, b.ResponseLimit()); err != nil {
		if errors.Is(err, ErrAnswerBudget) {
			return nil // The original response still provides the exact replacement path.
		}
		return err
	}
	var buf bytes.Buffer
	encoder := json.NewEncoder(&buf)
	encoder.SetEscapeHTML(false)
	if err := encoder.Encode(body); err != nil {
		return err
	}
	ciphertext := q.Box.Seal(buf.Bytes(), q.associated(kind+"/input/"+id.String(), true))
	if len(ciphertext) > 2<<20 {
		return nil
	}
	if err := store.SaveChoice(ctx, id, ciphertext, q.Now, deadline); err != nil {
		return err
	}
	*a = out
	return nil
}

// The directory can validate an advertised continuation without reading
// or consuming the sealed intent. The store is consulted only on dispatch.
func (q Query) choiceSelector(name string, args object) (domain.Branch, uuid.UUID, int, bool) {
	token, ok := strings.CutPrefix(arg(args, "choice_ref"), "ch_")
	if ok && len(args) == 1 && len(token) <= 128 {
		q.Tool = name
		for _, tool := range q.Catalog {
			if tool.Name != name {
				continue
			}
			for _, b := range tool.Branches {
				if !offersChoice(b) {
					continue
				}
				data, valid := q.decode(q.choiceKind(b.Right), token, true)
				if valid && len(data) == 17 {
					return b, uuid.UUID(data[:16]), int(data[16]), true
				}
			}
		}
	}
	return domain.Branch{}, uuid.Nil(), 0, false
}

// ResolveChoice runs before Bind. A selector is valid only by itself. The
// selected row is authenticated before consuming the common intent. Restore
// only the server-selected slot and send the whole request through normal
// binding, validation, idempotency, preview and approval handling.
func (q *Query) ResolveChoice(ctx context.Context, store ChoiceStore) (bool, error) {
	b, id, index, valid := q.choiceSelector(q.Tool, q.Args)
	if !valid {
		return false, nil
	}
	ciphertext, err := store.ConsumeChoice(ctx, id, q.Now)
	if errors.Is(err, ErrOperationNotFound) {
		return false, nil
	}
	if err != nil {
		return false, err
	}
	return q.restoreChoice(b, id, index, ciphertext), nil
}

func (q *Query) restoreChoice(b domain.Branch, id uuid.UUID, index int, ciphertext []byte) bool {
	plain, err := q.Box.Open(ciphertext, q.associated(q.choiceKind(b.Right)+"/input/"+id.String(), true))
	var saved pendingChoice
	if err != nil || json.Unmarshal(plain, &saved) != nil || !q.Now.Before(saved.Deadline) ||
		index >= len(saved.Refs) || !saved.Slot.fill(saved.Args, saved.Refs[index]) || !b.ValidInput(saved.Args) {
		return false
	}
	q.Args, q.choiceDeadline = saved.Args, saved.Deadline
	return true
}
