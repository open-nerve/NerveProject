package bootstrap

import (
	"fmt"
	"net/http"
	"slices"
	"strings"
	"testing"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver/apitest"
	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
	"github.com/open-nerve/NerveProject/server/migrations"
)

// Every write of the contract that needs a token has one row (M8 design
// 3.8; M8 P3a spec §2.9, R1, R2), operation by operation, so an operation
// added later is covered without a new test: a new account's session sends
// each, with the first body BodyCases gives that the structure check refuses
// when the operation takes a JSON body (400: nothing changes) and to its
// Target otherwise (an id or a slug no row has: 404 mostly), deactivateMe
// last. Its row is the marker: once it is there, every call before it is
// written. The account's rows are exactly the contract's writes by method
// and route (op.Pattern()), one each, of its session, each with its own
// request id and the status it was answered: a method, a status or an
// operation the log leaves out fails here.
func TestEveryAuthenticatedWriteHasOneCallLogRow(t *testing.T) {
	t.Parallel()
	url := pgtest.NewDatabase(t)
	base, pool := startApp(t, testConfig(t, url, false), migrations.FS()), openPool(t, url)
	contract := apitest.Load(t)
	token := registerAccount(t, contract, base, "every-write@example.com").AccessToken

	var writes []apitest.Operation
	var deactivate *apitest.Operation
	for _, op := range contract.Operations() {
		switch {
		case op.Public || !slices.Contains(callLogWrites, op.Method):
		case op.ID == "deactivateMe":
			deactivate = &op
		default:
			writes = append(writes, op)
		}
	}
	if deactivate == nil || len(writes) == 0 {
		t.Fatalf("the contract has %d writes that need a token and deactivateMe %v; want both", len(writes), deactivate != nil)
	}
	writes = append(writes, *deactivate)

	type sent struct {
		requestID string
		status    int
	}
	answered := map[string]sent{}
	for i, op := range writes {
		var body []byte
		if op.HasJSONBody() {
			refused := slices.IndexFunc(op.BodyCases(), func(c apitest.BodyCase) bool { return !c.Accepted })
			if refused < 0 {
				t.Fatalf("%s: no body case the structure check refuses", op.Pattern())
			}
			body = op.BodyCases()[refused].Body
		}
		req := newRequest(t, op.Method, base+op.Target(), token, body)
		id := fmt.Sprintf("every-write-%03d", i)
		req.Header.Set(httpserver.HeaderRequestID, id)
		res, out := send(t, req)
		contract.CheckResponse(t, req, res)
		if body != nil && res.StatusCode != http.StatusBadRequest {
			t.Errorf("%s with %s = %d %s; want the structure check's 400", op.Pattern(), body, res.StatusCode, out)
		}
		// Consent, approval and connection routes use a server-generated ID so the
		// caller cannot inject arbitrary strings into a persistent audit row.
		actual := res.Header.Get(httpserver.HeaderRequestID)
		if strings.HasPrefix(op.Target(), "/api/v0/me/consents") || strings.HasPrefix(op.Target(), "/api/v0/me/connections") ||
			strings.HasPrefix(op.Target(), "/api/v0/me/approvals") {
			if _, err := uuid.Parse(actual); err != nil || actual == id {
				t.Fatal("missing independent request ID", op.ID)
			}
			id = actual
		} else if id != actual {
			t.Fatal("request ID changed", op.ID)
		}
		answered[op.Pattern()] = sent{id, res.StatusCode}
	}
	awaitCall(t, pool, answered[deactivate.Pattern()].requestID)

	rows := callRows(t, pool, userIDOf(t, pool, "every-write@example.com"))
	seen := map[string]int{}
	for _, row := range rows {
		pattern := row.Method + " " + row.Route
		seen[pattern]++
		want, ok := answered[pattern]
		switch {
		case !ok:
			t.Errorf("a row of %s, which the test did not send: %+v", pattern, row)
		case row.RequestID != want.requestID || row.Status != want.status || row.Kind != "session" || row.APITokenID != nil:
			t.Errorf("%s: the row %+v; want request %s, status %d, a session's", pattern, row, want.requestID, want.status)
		}
	}
	for _, op := range writes {
		if n := seen[op.Pattern()]; n != 1 {
			t.Errorf("%s (%s): %d rows, want one", op.Pattern(), op.ID, n)
		}
	}
	t.Logf("%d writes that need a token, %d rows", len(writes), len(rows))
}
