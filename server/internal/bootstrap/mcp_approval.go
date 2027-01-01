package bootstrap

import (
	"context"
	"errors"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/identity"
	"github.com/open-nerve/NerveProject/server/internal/modules/mcp"
	"github.com/open-nerve/NerveProject/server/internal/modules/notification"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

type operationReviews struct {
	store        mcp.OperationStore
	box          mcp.ReferenceBox
	notification notification.Provided
}

func (c composition) operationReviews() (operationReviews, error) {
	box, err := c.keys.Sealer("mcp-operation")
	return operationReviews{store: mcp.NewOperationStore(c.pool, c.tx.requests, operationAudit(c.audit)), box: box, notification: c.notification}, err
}

func approvalRecord(r mcp.OperationRecord) identity.ApprovalRecord {
	b := r.Binding
	return identity.ApprovalRecord{ID: r.ID, User: b.User, WorkspaceID: b.Workspace, Grant: b.Grant, ConnectionID: b.Connection, Version: b.Version,
		Client: b.Client, Resource: b.Resource, Issuer: b.Issuer, Tool: r.Tool, HighRisk: r.HighRisk, Status: r.Status, Digest: r.PlanDigest,
		CreatedAt: r.CreatedAt, ExpiresAt: r.ExpiresAt, Steps: r.StepCount, Completed: len(r.Receipts)}
}
func approvalError(err error) error {
	if errors.Is(err, mcp.ErrOperationNotFound) || errors.Is(err, mcp.ErrOperationState) || errors.Is(err, mcp.ErrOperationExpired) {
		return shared.Forbidden()
	}
	return err
}

func (o operationReviews) Recent(ctx context.Context, user uuid.UUID, now time.Time) ([]identity.ApprovalRecord, error) {
	pending, err := o.store.ListPending(ctx, user, now, 50)
	if err != nil {
		return nil, err
	}
	recent, err := o.store.ListOwned(ctx, user, uuid.Nil(), 30)
	if err != nil {
		return nil, err
	}
	seen := map[uuid.UUID]bool{}
	items := []identity.ApprovalRecord{}
	var marks []uuid.UUID
	for _, r := range append(pending, recent...) {
		if seen[r.ID] || r.Binding.User != user {
			continue
		}
		seen[r.ID] = true
		item := approvalRecord(r)
		if r.Tool == "update_notifications" && r.External && r.Status != "prepared" && r.Status != "approval_required" {
			marks = append(marks, r.ID)
		}
		if r.Status == "prepared" || r.Status == "approval_required" {
			item.Handoff = (mcp.Contracts{}).HandoffKind(r, o.box)
		}
		if p := r.Approval; p != nil {
			item.Bound = &identity.ApprovalSubject{UserID: p.UserID, SessionID: p.SessionID, BrowserKey: p.BrowserKey, BrowserEpoch: p.BrowserEpoch}
			if !p.ApprovedAt.IsZero() && p.ExpiresAt.Before(item.ExpiresAt) {
				item.ExpiresAt = p.ExpiresAt
			}
		}
		if r.FailureCode == "rejected" {
			item.Status = "rejected"
		}
		if (r.Status == "approval_required" || r.Status == "prepared") && !now.Before(item.ExpiresAt) {
			item.Status = "expired"
		}
		items = append(items, item)
	}
	if len(marks) > 0 {
		if err := o.appendMarkProgress(ctx, user, marks, items, now); err != nil {
			return nil, err
		}
	}
	return items, nil
}

func (o operationReviews) Locate(ctx context.Context, user, id uuid.UUID) (identity.ApprovalRecord, error) {
	r, err := o.store.Owned(ctx, user, id, false)
	item := approvalRecord(r)
	if err == nil {
		item.Handoff = (mcp.Contracts{}).HandoffKind(r, o.box)
	}
	return item, approvalError(err)
}

func browserSubject(s identity.ApprovalSubject) mcp.OperationApproval {
	return mcp.OperationApproval{UserID: s.UserID, SessionID: s.SessionID, BrowserKey: s.BrowserKey, BrowserEpoch: s.BrowserEpoch}
}

func (o operationReviews) Review(ctx context.Context, before identity.ApprovalRecord, w identity.ConsentWorkspace, s identity.ApprovalSubject, bind bool, now time.Time) ([]string, error) {
	r, err := o.store.Owned(ctx, s.UserID, before.ID, true)
	if err != nil {
		return nil, approvalError(err)
	}
	b := r.Binding
	if before.Status != r.Status || before.Handoff != (mcp.Contracts{}).HandoffKind(r, o.box) ||
		r.ID != before.ID || before.User != s.UserID || w.ID != b.Workspace || before.WorkspaceID != b.Workspace ||
		before.Client != b.Client || before.ConnectionID != b.Connection || before.Grant != b.Grant || before.Version != b.Version ||
		before.Resource != b.Resource || before.Issuer != b.Issuer || before.Digest != r.PlanDigest || before.Tool != r.Tool ||
		before.HighRisk != r.HighRisk || !before.ExpiresAt.Equal(r.ExpiresAt) || (!bind && r.Approval == nil) {
		return nil, shared.Forbidden()
	}
	active := mcp.OperationScope{Complete: w.Complete, WorkspaceKeys: capabilityKeys(w.Rights), Excluded: w.Excluded, Limits: map[uuid.UUID]mcp.Limit{}}
	for _, p := range w.Projects {
		active.Limits[p.ID] = mcp.Limit{Project: p.ID, Epoch: p.Epoch, OwnOnly: p.OwnOnly, Keys: capabilityKeys(p.Rights)}
	}
	subject := browserSubject(s)
	if r.Status == "prepared" && before.Handoff != "" {
		changes, err := (mcp.Contracts{}).HandoffReview(r, o.box, active, subject, now)
		return changes, approvalError(err)
	}
	changes, err := (mcp.Contracts{}).ReviewApproval(r, o.box, active, subject, now)
	if err != nil {
		return nil, approvalError(err)
	}
	if bind && r.Approval == nil {
		if err := o.store.BindApproval(ctx, s.UserID, r.ID, r.PlanDigest, subject, now); err != nil {
			return nil, approvalError(err)
		}
	}
	return changes, nil
}

func (o operationReviews) RecordDecision(ctx context.Context, r identity.ApprovalRecord, s identity.ApprovalSubject, allow bool, now, until time.Time) error {
	var stamp *mcp.OperationApproval
	if allow {
		subject := browserSubject(s)
		subject.ApprovedAt, subject.ExpiresAt = now, until
		stamp = &subject
	}
	return approvalError(o.store.RecordDecision(ctx, s.UserID, r.ID, r.Digest, stamp, now))
}
