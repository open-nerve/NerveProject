package bootstrap

import (
	"net/http"
	"testing"
	"uuid"
)

func approvalRequests(token string) map[string]heldWrite {
	const base = "/api/v0/me/approvals"
	id := uuid.NewV7().String()
	one := base + "/" + id
	return map[string]heldWrite{
		"listApprovals":         {"GET", base, token, ""},
		"presentApproval":       {"POST", base, token, `{"approval_id":"` + id + `"}`},
		"verifyApproval":        {"POST", one + "/verify", token, `{"decision_token":"example","password":"Tr0ub4dor&3"}`},
		"prepareDestination":    {"POST", "/api/v0/me/connections/" + id + "/destination", token, `{"version":1,"action":"create","decision_token":"example","url":"https://example.org/path"}`},
		"listConnectionHistory": {"GET", "/api/v0/me/connection-history", token, ""},
		"handoffApproval":       {"POST", one + "/handoff", token, `{"decision_token":"example"}`},
		"decideApproval":        {"POST", one + "/decision", token, `{"decision_token":"example","allow":false}`},
	}
}

func TestMCPApprovalRequiresSession(t *testing.T) {
	t.Parallel()
	w := newIssueWorldWith(t, browserConfig(t))
	session := registerAccount(t, w.contract, w.base, "approval@corp.com")
	pat := createPAT(t, w.contract, w.base, session.AccessToken)
	_, cookie := pendingBrowser(t, w.base, nil)
	for token, want := range map[string]int{"": http.StatusUnauthorized, pat.Token: http.StatusForbidden} {
		for name, request := range approvalRequests(token) {
			status, body := browserCall(t, w.contract, w.base, request, cookie, testPublicURL)
			if status != want || want == http.StatusForbidden && problemCode(t, []byte(body)) != "forbidden" {
				t.Errorf("%s expected %d, status %d", name, want, status)
			}
		}
	}
	request := approvalRequests(session.AccessToken)["listApprovals"]
	if status, _ := browserCall(t, w.contract, w.base, request, cookie, testPublicURL); status != 200 {
		t.Fatalf("session list returned HTTP %d", status)
	}
	for _, origin := range []string{"", "https://other.example", testPublicURL} {
		request = approvalRequests(session.AccessToken)["decideApproval"]
		if status, _ := browserCall(t, w.contract, w.base, request, cookie, origin); status != 403 {
			t.Fatalf("absent operation decision HTTP %d", status)
		}
	}
	req := newRequest(t, "POST", w.base+request.path[:len(request.path)-len("decision")]+"handoff", session.AccessToken, []byte(`{"decision_token":"example"}`))
	req.AddCookie(cookie)
	req.Header.Set("Origin", testPublicURL)
	res, _ := send(t, req)
	if res.StatusCode != 403 {
		t.Fatalf("missing handoff accepted HTTP %d", res.StatusCode)
	}
}

func TestMCPConnectionHistoryRejectsInvalidInterval(t *testing.T) {
	t.Parallel()
	w := newIssueWorldWith(t, browserConfig(t))
	request := approvalRequests(w.tokens["alice"])["listConnectionHistory"]
	request.path += "?since=2027-01-01T00:00:00Z&until=2027-01-01T00:00:00Z"
	status, body := browserCall(t, w.contract, w.base, request, nil, testPublicURL)
	if status != http.StatusUnprocessableEntity || refusalOf(t, []byte(body), false) != "validation_failed until out_of_range" {
		t.Fatalf("empty history interval: HTTP %d, want 422 validation_failed for until", status)
	}
}
