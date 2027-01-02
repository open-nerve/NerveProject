package app

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"maps"
	"strings"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/mcp/domain"
)

// The user confirms facts from the same immutable plan later passed to
// the native commands. Neither human-readable names nor MCP arguments
// are re-resolved during recovery.
type OperationPlan struct {
	Steps                                  []PlannedStep
	Approval, HighRisk, Continue, External bool
}

// Complete is read from the current grant, independently of the frozen
// set. A new, unselected project can invalidate coverage without changing IDs.
type OperationScope struct {
	WorkspaceKeys domain.Choices
	Excluded      []uuid.UUID
	Complete      bool
	Limits        map[uuid.UUID]domain.Limit
}

type PlannedStep struct {
	PrivateSummary   string
	WorkspaceKeys    domain.Choices
	RequiresComplete bool
	Command          NativeStep
	TargetProjects   map[uuid.UUID]uuid.UUID
	Impact           NativeImpact
	Limits           []domain.Limit
	Key, Summary     string
	// Additional modules can provide their own validated native payload.
}

func digestBytes(b []byte) string {
	sum := sha256.Sum256(b)
	return hex.EncodeToString(sum[:])
}
func keyDigest(key string) string { return digestBytes([]byte(key)) }
func (q Query) intentDigest() string {
	args := maps.Clone(q.Args)
	delete(args, "request_key")
	if args["preview"] == false {
		delete(args, "preview")
	}
	data, _ := json.Marshal([]any{q.Tool, args})
	return digestBytes(data)
}
func (q Query) OperationReference(id uuid.UUID) string {
	return "op_" + q.encodeUntil("operation", id[:], false, q.Now.Add(7*24*time.Hour))
}
func (q Query) operationID(v string) (uuid.UUID, bool) {
	var id uuid.UUID
	encoded, ok := strings.CutPrefix(v, "op_")
	if !ok {
		return id, false
	}
	data, ok := q.decode("operation", encoded, false)
	if !ok || len(data) != len(id) {
		return id, false
	}
	copy(id[:], data)
	return id, id != uuid.Nil()
}

func operationAAD(r OperationRecord) []byte {
	data, _ := json.Marshal([]any{"nerve/operation/v1", r.Binding, r.ID, r.Tool, r.KeyDigest, r.ArgsDigest, r.PlanDigest, r.ApprovalRequired, r.HighRisk, r.External, r.StepCount})
	return data
}

func (q Query) freeze(plan OperationPlan, box ReferenceBox, key string) (OperationRecord, error) {
	if box == nil || len(plan.Steps) == 0 || len(plan.Steps) > 20 {
		return OperationRecord{}, ErrOperationState
	}
	status, _ := domain.BeginOperation(false, plan.Approval || plan.HighRisk, key)
	if status == "needs_input" {
		return OperationRecord{}, ErrOperationState
	}
	if key == "" {
		key = uuid.NewV7().String()
	}
	data, err := json.Marshal(plan)
	if err != nil {
		return OperationRecord{}, err
	}
	r := OperationRecord{ID: uuid.NewV7(), Binding: q.Binding, Tool: q.Tool, KeyDigest: keyDigest(key), ArgsDigest: q.intentDigest(), PlanDigest: digestBytes(data), StepCount: len(plan.Steps),
		ApprovalRequired: plan.Approval || plan.HighRisk, HighRisk: plan.HighRisk, External: plan.External, CreatedAt: q.Now, ExpiresAt: q.Now.Add(10 * time.Minute), Status: status,
		UpdatedAt: q.Now, Summary: fmt.Sprintf(q.Text("%s · %d 步", "%s · %d steps"), q.Tool, len(plan.Steps))}
	// Rotating the access token preserves the grant. Reauthorization does not.
	if !q.GrantExpiresAt.IsZero() && q.GrantExpiresAt.Before(r.ExpiresAt) {
		r.ExpiresAt = q.GrantExpiresAt
	}
	r.Plan = box.Seal(data, operationAAD(r))
	return r, nil
}
func openPlan(r OperationRecord, box ReferenceBox) (OperationPlan, error) {
	var p OperationPlan
	if box == nil || len(r.Plan) == 0 {
		return p, ErrOperationState
	}
	b, err := box.Open(r.Plan, operationAAD(r))
	if err != nil || r.PlanDigest != digestBytes(b) || json.Unmarshal(b, &p) != nil || len(p.Steps) == 0 || len(p.Steps) != r.StepCount {
		return OperationPlan{}, ErrOperationState
	}
	return p, nil
}

func OperationSummary(r OperationRecord, box ReferenceBox) ([]string, error) {
	p, err := openPlan(r, box)
	if err != nil {
		return nil, err
	}
	out := make([]string, 0, len(p.Steps))
	for _, s := range p.Steps {
		summary := s.PrivateSummary
		if summary == "" {
			summary = s.Summary
		}
		out = append(out, summary)
	}
	return out, nil
}

func (s PlannedStep) permitted(active OperationScope) bool {
	if len(s.WorkspaceKeys) > 0 {
		for k, required := range s.WorkspaceKeys {
			if required && !active.WorkspaceKeys[k] {
				return false
			}
		}
	}
	if len(s.Limits) == 0 && len(s.WorkspaceKeys) == 0 || s.RequiresComplete && (!active.Complete || len(active.Limits) != len(s.Limits)) {
		return false
	}
	for _, limit := range s.Limits {
		l, ok := active.Limits[limit.Project]
		if !ok || l.Project != limit.Project || limit.Epoch != l.Epoch || !limit.OwnOnly && l.OwnOnly || len(limit.Keys) == 0 {
			return false
		}
		for k, required := range limit.Keys {
			if required && !l.Keys[k] {
				return false
			}
		}
	}
	return true
}
func CanReview(r OperationRecord, box ReferenceBox, active OperationScope) bool {
	p, err := openPlan(r, box)
	if err != nil {
		return false
	}
	for _, s := range p.Steps {
		if !s.permitted(active.forStep(s, r)) {
			return false
		}
	}
	return true
}
