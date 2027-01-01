package bootstrap

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"slices"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/asset"
	"github.com/open-nerve/NerveProject/server/internal/modules/identity"
	"github.com/open-nerve/NerveProject/server/internal/modules/mcp"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

func fileStamp(data []byte) string              { sum := sha256.Sum256(data); return hex.EncodeToString(sum[:]) }
func (c composition) fileLedger() mcp.FileStore { return mcp.NewFileStore(c.pool, c.tx.requests) }

func decodeFile(s mcp.NativeStep) (filePlan, error) {
	var p filePlan
	if s.Area != "files" || s.Workspace == uuid.Nil() || s.Expected != fileStamp(s.Payload) ||
		json.Unmarshal(s.Payload, &p) != nil || len(p.Hosts) == 0 || p.Hosts[len(p.Hosts)-1].ProjectID != s.Project {
		return p, shared.ErrNotVisible
	}
	return p, nil
}

func (c composition) fileGuard(p filePlan, s mcp.NativeStep, op uuid.UUID, protect func(context.Context) error, finish func(context.Context, asset.FileFacts) error) asset.FileGuard {
	ledger := c.fileLedger()
	return asset.FileGuard{
		Check: func(ctx context.Context, hosts []asset.Host, rows map[uuid.UUID]asset.FileFacts) error {
			if !slices.Equal(hosts, p.Hosts) {
				return shared.ErrNotVisible
			}
			if target := hosts[len(hosts)-1]; target.Scope.Kind == asset.ScopeIssue && s.Right != "F.open" {
				intake, err := c.live.issue.FileUsesIntake(ctx, target.IssueID)
				if err != nil || p.Intake != intake {
					return shared.ErrNotVisible
				}
			}
			if p.Source != nil {
				if rows[p.Source.ID] != *p.Source {
					return shared.ErrNotVisible
				}
			}
			if len(rows) > 0 && (s.Right == "F.upload" || s.Right == "F.copy" && len(rows) > 1) {
				saved, err := ledger.ReservedFile(ctx, op)
				if err != nil {
					return err
				}
				target := rows[saved.TargetID]
				if target.ID != saved.TargetID || target.Name != p.New.Name || target.Purpose != p.New.Purpose ||
					target.ContentType != p.New.ContentType || target.Size != p.New.Size || target.Host != hosts[len(hosts)-1] {
					return shared.ErrNotVisible
				}
			}
			return protect(ctx)
		},
		Reserve: func(ctx context.Context, file asset.FileFacts, candidate uuid.UUID, until time.Time) error {
			if file.Host != p.Hosts[len(p.Hosts)-1] || file.Uploaded || file.Bound {
				return shared.ErrNotVisible
			}
			return ledger.ReserveFile(ctx, mcp.FileReservation{OperationID: op, TargetID: file.ID, CandidateID: candidate, LeaseUntil: until})
		},
		Finish: func(ctx context.Context, file asset.FileFacts) error {
			if finish == nil || file.Host != p.Hosts[len(p.Hosts)-1] {
				return shared.ErrNotVisible
			}
			if s.Right == "F.copy" || s.Right == "F.upload" {
				saved, err := ledger.ReservedFile(ctx, op)
				if err != nil || saved.TargetID != file.ID || !file.Uploaded {
					return shared.ErrNotVisible
				}
			}
			return finish(ctx, file)
		},
	}
}

func fileReceipt(s mcp.NativeStep, f asset.FileFacts) mcp.NativeReceipt {
	rc := mcp.NativeReceipt{Changed: true, Project: s.Project, Resource: f.ID, Fields: []string{"file"}, Count: 1}
	if f.Bound && s.Right != "F.open" && s.Right != "F.delete" {
		rc.Bindings = 1
	}
	return rc
}
func (c composition) applyFile(ctx context.Context, s mcp.NativeStep, h mcp.NativeHooks) (mcp.NativeReceipt, error) {
	var receipt mcp.NativeReceipt
	p, err := decodeFile(s)
	if err != nil || p.Source == nil || h.Reserve == nil {
		return receipt, shared.ErrNotVisible
	}
	f := c.live.asset.DelegatedFiles()
	impact := mcp.NativeImpact{Stamp: fileStamp(s.Payload)}
	guard := c.fileGuard(p, s, h.OperationID, func(ctx context.Context) error { return h.Reserve(ctx, impact) }, func(ctx context.Context, row asset.FileFacts) error {
		if err := h.Protect(ctx, impact); err != nil {
			return err
		}
		receipt = fileReceipt(s, row)
		return h.Receipt(ctx, receipt)
	})
	switch s.Right {
	case "F.copy":
		err = f.Copy(ctx, p.Source.ID, p.New, guard)
	case "F.delete":
		err = f.Remove(ctx, p.Source.ID, guard)
	default:
		err = shared.ErrNotVisible
	}
	return receipt, err
}

func (c composition) handoffFile(ctx context.Context, engine mcp.OperationEngine, q mcp.Query, r mcp.OperationRecord, step mcp.PlannedStep,
	input identity.HandoffInput) (identity.HandoffResult, error) {
	var out identity.HandoffResult
	s := step.Command
	p, err := decodeFile(s)
	if err != nil || r.Status != "prepared" || r.Binding != q.Binding || r.Approval == nil || r.Approval.UserID != q.User {
		return out, shared.Forbidden()
	}
	ctx = q.PersonalScope(ctx)
	files := c.live.asset.DelegatedFiles()
	if s.Right == "F.upload" && input.File != nil && !input.Complete {
		in := input.File
		if in.Name != p.New.Name || in.Size != p.New.Size || in.ContentType != p.New.ContentType {
			return out, shared.Forbidden()
		}
		guard := c.fileGuard(p, s, r.ID, func(ctx context.Context) error { return engine.ProtectUpload(ctx, r, step) }, nil)
		signed, err := files.StartUpload(ctx, p.New, guard)
		if err != nil {
			return out, err
		}
		up := &identity.HandoffUpload{URL: signed.URL, ExpiresAt: signed.ExpiresAt}
		for k, v := range signed.Headers {
			up.Headers = append(up.Headers, identity.HandoffHeader{Name: k, Value: v})
		}
		return identity.HandoffResult{Status: "waiting_upload", Upload: up}, nil
	}
	var target uuid.UUID
	switch {
	case input.File == nil && input.Complete && s.Right == "F.upload":
		saved, err := c.fileLedger().ReservedFile(ctx, r.ID)
		if err != nil {
			return out, shared.Forbidden()
		}
		target = saved.TargetID
	case input.File == nil && !input.Complete && s.Right == "F.open" && p.Source != nil:
		target = p.Source.ID
	default:
		return out, shared.Forbidden()
	}
	now := engine.Now()
	claim, err := engine.Store.Claim(ctx, q.Binding, r.ID, now, now.Add(30*time.Second))
	if err != nil || claim.PlanDigest != r.PlanDigest || claim.Approval == nil || *claim.Approval != *r.Approval {
		return out, shared.Forbidden()
	}
	guard := c.fileGuard(p, s, r.ID, func(ctx context.Context) error { return engine.ProtectStep(ctx, claim, step, 0, step.Impact) }, func(ctx context.Context, row asset.FileFacts) error {
		if row.ID != target {
			return shared.ErrNotVisible
		}
		out.Status = fileStage(row)
		return engine.SaveStep(ctx, claim, step, 0, fileReceipt(s, row))
	})
	if s.Right == "F.open" {
		signed, err := files.Open(ctx, target, guard)
		if err != nil {
			return identity.HandoffResult{}, err
		}
		out.Status, out.URL, out.ExpiresAt = "opened", signed.URL, signed.ExpiresAt
	} else if err := files.Complete(ctx, target, guard); err != nil {
		return identity.HandoffResult{}, err
	}
	if err := engine.Store.Finish(ctx, r.ID, claim.LeaseEpoch, "ok", engine.Now()); err != nil {
		return identity.HandoffResult{}, err
	}
	return out, nil
}
