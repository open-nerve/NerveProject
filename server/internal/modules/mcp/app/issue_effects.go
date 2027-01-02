package app

import (
	"context"
	"slices"
	"time"
)

// Native execution rechecks the frozen impact before committing. Only the
// fact that a default took effect belongs in the receipt, never its value.
func issueReceiptFields(step PlannedStep, fields []string) []string {
	switch step.Command.Right {
	case "W.create", "W.submit", "T.accept", "B.publish":
		fields = slices.Clip(fields)
		if step.Impact.DefaultState {
			fields = append(fields, "default_state")
		}
		if step.Impact.DefaultAssignee {
			fields = append(fields, "default_assignee")
		}
	}
	return fields
}

func (e OperationEngine) issueEffect(ctx context.Context, q Query, rc StepReceipt, row object) bool {
	if len(rc.Resources) < 2 {
		return false
	}
	p, ok := q.issueProject(rc.Resources[0])
	if !ok {
		return false
	}
	if rc.Code == "W.delete" {
		if !p.Keys["W.delete"] || p.OwnOnly {
			return false
		}
		if len(rc.Fields) > 0 {
			row["fields"] = rc.Fields
		}
		return true
	}
	if e.Details == nil || !p.Keys["R.issue:issue"] || rc.Sequence <= 0 {
		return false
	}
	item, key, err := q.loadDetail(q.Scoped(ctx, "R.issue"), e.Details, DetailTarget{Project: p.ID, ID: rc.Resources[1]}, false)
	if err != nil || item.ID != rc.Resources[1] || item.SequenceID != rc.Sequence {
		return false
	}
	row["key"] = key
	row["url"] = q.Issuer + "/" + q.Slug + "/browse/" + key
	row["revision"] = rc.Revision
	row["ref"] = q.Ref("issue", p.ID, item.ID)
	if len(rc.Targets)+len(rc.Unchanged) > 0 {
		e.graphEffects(ctx, q, rc, row)
	} else if len(rc.Resources) >= 3 {
		if kind := resourceKind(rc.Code); kind != "" {
			row["resource_ref"] = q.Ref(kind, p.ID, rc.Resources[2])
		}
	}
	issueEffectFields(p, item, rc, row)
	return true
}

// Keep fields compatible with old receipts. Derive bounded values only from
// the already authorized read of the same revision, never from the plan.
func issueEffectFields(p Project, item DetailItem, rc StepReceipt, row object) {
	var fields, defaults []string
	canReport := rc.Status == "ok" && p.Keys[rc.Code]
	for _, field := range rc.Fields {
		switch field {
		case "default_state":
			if canReport {
				defaults = append(defaults, "state")
			}
		case "default_assignee":
			if canReport && p.Keys["W.default"] {
				defaults = append(defaults, "assignees")
			}
		default:
			fields = append(fields, field)
		}
	}
	if len(fields) > 0 {
		row["fields"] = fields
	}
	if len(defaults) > 0 {
		row["defaults"] = defaults
	}
	if !canReport || item.UpdatedAt.IsZero() || rc.Revision != item.UpdatedAt.UTC().Format(time.RFC3339Nano) {
		return
	}
	values := object{}
	if slices.Contains(fields, "due") && p.Keys["W.schedule"] {
		values["due"] = nil
		if item.TargetDate != nil {
			values["due"] = item.TargetDate.String()
		}
	}
	if slices.Contains(fields, "priority") && p.Keys["W.priority"] {
		switch item.Priority {
		case "urgent", "high", "medium", "low", "none":
			values["priority"] = item.Priority
		}
	}
	if len(values) > 0 {
		row["values"] = values
	}
}
