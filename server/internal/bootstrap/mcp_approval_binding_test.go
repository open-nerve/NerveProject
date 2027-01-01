package bootstrap

import (
	"context"
	"net/url"
	"strings"
	"testing"
	"time"
	"uuid"

	identityapp "github.com/open-nerve/NerveProject/server/internal/modules/identity/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/mcp"

	"github.com/open-nerve/NerveProject/server/internal/shared"
)

type pendingDecision struct {
	*exchangeRig
	proofFixture
	reviews operationReviews
	query   mcp.Query
	access  string
}

func setupPendingDecision(t *testing.T) pendingDecision {
	t.Helper()
	e := newExchangeRig(t)
	p := e.proof(t)
	raw, err := p.submit(e)
	if err != nil {
		t.Fatal(err)
	}
	redirect, err := url.Parse(raw)
	if err != nil {
		t.Fatal("redirect")
	}
	code := exchangeCode{raw: redirect.Query().Get("code")}
	tokens := readExchange(t, e.post("token", code.form(), ""), 200, "")
	access, err := e.service.Access(p.ctx, tokens.Access)
	if err != nil {
		t.Fatal(err)
	}
	g := access.Grant
	reviews := e.service.Reviews.(operationReviews)
	query := mcp.Query{Box: reviews.box, Tool: "batch_update_issues"}
	query.Binding = mcp.Binding{User: g.UserID, Workspace: g.WorkspaceID, Client: g.ClientID, Grant: g.ID, Connection: g.ConnectionID, Version: g.Version, Issuer: g.Issuer, Resource: g.Resource}
	query.Current.Projects = []mcp.Limit{{Project: e.world.web, Epoch: access.Active.Projects[0].Epoch, Keys: mcp.Choices{"J.update": true}}}
	return pendingDecision{e, p, reviews, query, tokens.Access}
}

// P2's fixture injects one eligible high-risk branch. Everything after
// planning (including the envelope, user, grant and stamps) is real.
func (p pendingDecision) freeze(t *testing.T, high bool) uuid.UUID {
	t.Helper()
	q := p.query
	q.Now = p.clock.Now()
	engine := mcp.OperationEngine{Store: p.reviews.store, Vault: p.reviews.box, Now: p.clock.Now, BuildPlan: func(context.Context, mcp.Query) (mcp.OperationPlan, mcp.Answer, error) {
		return mcp.OperationPlan{Approval: true, HighRisk: high, Steps: []mcp.PlannedStep{
			{Summary: "WEB-1 high", Limits: q.Current.Projects}, {Summary: "WEB-2 high", Limits: q.Current.Projects},
		}}, mcp.Answer{}, nil
	}}
	answer, err := engine.Run(p.ctx, q)
	if err != nil || answer.Status != "approval_required" {
		t.Fatal("plan", err, answer.Status, answer.Code)
	}
	link, _ := answer.Data["approval_url"].(string)
	id, err := uuid.Parse(strings.TrimPrefix(link, testPublicURL+"/settings/connections#approval="))
	if err != nil {
		t.Fatal("approval locator")
	}
	return id
}

func (p pendingDecision) review(t *testing.T, id uuid.UUID) string {
	t.Helper()
	row, token, err := p.service.PresentApproval(p.ctx, id)
	if err != nil || row.Completed != 0 || row.Steps != 2 || strings.Join(row.Changes, ",") != "WEB-1 high,WEB-2 high" || token == "" || row.Workspace == "" {
		t.Fatal("review", err)
	}
	return token
}
func (p pendingDecision) record(t *testing.T, id uuid.UUID, status string) mcp.OperationRecord {
	t.Helper()
	row, err := p.reviews.store.Owned(p.ctx, p.query.User, id, false)
	if err != nil || row.Status != status || len(row.Receipts) != 0 {
		t.Fatal("progress", row.Status, err)
	}
	var count int
	if err := p.world.pool.QueryRow(p.ctx, "SELECT count(*) FROM issues").Scan(&count); err != nil || count != 0 {
		t.Fatal("decision wrote an issue", count, err)
	}
	return row
}

func TestMCPApprovalIntentAndExpiry(t *testing.T) {
	t.Parallel()
	p := setupPendingDecision(t)
	id, other := p.freeze(t, true), p.freeze(t, true)
	token := p.review(t, id)
	if token != p.review(t, id) {
		t.Fatal("could not reload the frozen decision")
	}
	otherToken := p.review(t, other)
	if _, err := p.service.VerifyApproval(p.ctx, id, token, "wrong"); err == nil {
		t.Fatal("bad password")
	}
	proof, err := p.service.VerifyApproval(p.ctx, id, token, "Tr0ub4dor&3")
	if err != nil {
		t.Fatal(err)
	}
	if p.service.DecideApproval(p.ctx, id, token, true, "") == nil || p.service.DecideApproval(p.ctx, other, otherToken, true, proof) == nil ||
		p.service.DecideApproval(p.ctx, id, otherToken, true, proof) == nil || p.service.DecideApproval(p.ctx, id, token, true, "1"+proof) == nil {
		t.Fatal("missing, modified or cross-intent evidence")
	}
	p.clock.Advance(5 * time.Minute)
	if p.service.DecideApproval(p.ctx, id, token, true, proof) == nil {
		t.Fatal("expired verification accepted")
	}
	p.record(t, id, "approval_required")
	if err := p.service.DecideApproval(p.ctx, other, otherToken, false, ""); err != nil {
		t.Fatal("rejection", err)
	}
	if len(p.record(t, other, "failed").Plan) != 0 {
		t.Fatal("rejected plan retained")
	}
	if p.service.DecideApproval(p.ctx, other, otherToken, false, "") == nil {
		t.Fatal("replayed refusal")
	}
	proof, err = p.service.VerifyApproval(p.ctx, id, token, "Tr0ub4dor&3")
	if err != nil {
		t.Fatal(err)
	}
	p.clock.Advance(time.Minute)
	if err := p.service.DecideApproval(p.ctx, id, token, true, proof); err != nil {
		t.Fatal("approval", err)
	}
	if p.service.DecideApproval(p.ctx, id, token, true, proof) == nil {
		t.Fatal("replayed decision")
	}
	approved := p.record(t, id, "prepared")
	if approved.Approval == nil || !approved.Approval.ExpiresAt.Equal(approved.ExpiresAt) {
		t.Fatal("wrong expiry")
	}
	rows, err := p.service.Approvals(p.ctx)
	if err != nil || len(rows) != 2 || len(rows[0].Changes) != 0 || len(rows[1].Changes) != 0 {
		t.Fatal("progress disclosed diff", err)
	}
	ordinary, expired := p.freeze(t, false), p.freeze(t, false)
	okay, late := p.review(t, ordinary), p.review(t, expired)
	p.clock.Advance(10*time.Minute - time.Microsecond)
	if err := p.service.DecideApproval(p.ctx, ordinary, okay, true, ""); err != nil {
		t.Fatal("before expiry", err)
	}
	p.clock.Advance(time.Microsecond)
	if p.service.DecideApproval(p.ctx, expired, late, true, "") == nil {
		t.Fatal("accepted at expiry")
	}
	p.record(t, expired, "approval_required")
}

func TestMCPApprovalCannotFollowBrowserSwitch(t *testing.T) {
	t.Parallel()
	p := setupPendingDecision(t)
	id, other := p.freeze(t, false), p.freeze(t, false)
	token, pending := p.review(t, id), p.review(t, other)
	if _, _, err := p.service.PresentApproval(identityapp.WithBrowser(p.ctx, identityapp.NewLocator()), id); err == nil {
		t.Fatal("lost browser rebound")
	}
	for _, actor := range []shared.Actor{{UserID: p.query.User, GrantID: p.query.Grant}, {UserID: p.world.ids["bob"], SessionID: uuid.NewV7()}} {
		if err := p.service.DecideApproval(shared.WithActor(p.ctx, actor), id, token, true, ""); err == nil {
			t.Fatal("wrong credential")
		}
	}
	for _, request := range approvalRequests(p.access) {
		if status, _ := browserCall(t, p.world.contract, p.world.base, request, p.cookie, testPublicURL); status != 401 {
			t.Fatalf("delegated access HTTP %d", status)
		}
	}
	if err := p.service.DecideApproval(p.ctx, id, token, true, ""); err != nil {
		t.Fatal(err)
	}
	stamp := p.record(t, id, "prepared").Approval
	check := func() error {
		return p.service.CheckApprovalBinding(p.ctx, stamp.UserID, stamp.SessionID, stamp.BrowserKey, stamp.BrowserEpoch)
	}
	login := heldWrite{"POST", "/api/v0/auth/login", "", `{"email":"bob@example.com","password":"Tr0ub4dor&3"}`}
	if status, _ := browserCall(t, p.world.contract, p.world.base, login, nil, testPublicURL); status != 200 || check() != nil {
		t.Fatal("independent browser invalidated a decision")
	}
	rows, err := p.service.Approvals(p.ctx)
	if err != nil || len(rows) != 2 || rows[0].Status == "expired" || rows[1].Status == "expired" {
		t.Fatal("valid decisions falsely expired", err)
	}
	if status, _ := browserCall(t, p.world.contract, p.world.base, login, p.cookie, testPublicURL); status != 200 || check() == nil {
		t.Fatal("stale decision after same-browser login")
	}
	if p.service.DecideApproval(p.ctx, other, pending, true, "") == nil {
		t.Fatal("stale tab approved")
	}
	if _, _, err := p.service.PresentApproval(p.ctx, other); err == nil {
		t.Fatal("stale tab rebound")
	}
	p.record(t, id, "prepared")
	p.record(t, other, "approval_required")
	rows, err = p.service.Approvals(p.ctx)
	if err != nil || len(rows) != 2 || rows[0].Status != "expired" || rows[1].Status != "expired" {
		t.Fatal("inactive browser still actionable in the owner list", err)
	}
	p.exchangeRig.access(t, p.access, true)
}

func TestMCPApprovalDoesNotRenewPasswordProof(t *testing.T) {
	t.Parallel()
	p := setupPendingDecision(t)
	id := p.freeze(t, true)
	token := p.review(t, id)
	proof, err := p.service.VerifyApproval(p.ctx, id, token, "Tr0ub4dor&3")
	if err != nil {
		t.Fatal(err)
	}
	until := p.clock.Now().Add(5 * time.Minute).Truncate(time.Microsecond)
	p.clock.Advance(4 * time.Minute)
	if err := p.service.DecideApproval(p.ctx, id, token, true, proof); err != nil {
		t.Fatal(err)
	}
	approved := p.record(t, id, "prepared")
	if approved.Approval == nil || !approved.Approval.ExpiresAt.Equal(until) || !approved.ExpiresAt.After(until) {
		t.Fatal("approval restarted the proof window")
	}
	p.clock.Advance(time.Minute)
	rows, err := p.service.Approvals(p.ctx)
	if err != nil || len(rows) != 1 || rows[0].Status != "expired" {
		t.Fatal("expired proof still actionable in the owner list", err)
	}
}
