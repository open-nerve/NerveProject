package apitest

import (
	"io"
	"maps"
	"net/http"
	"slices"
	"strings"
	"testing"
)

// A request checked against the contract is sent as the test wrote it:
// the check writes no documented default into it (M7-M8-06.1; M8 P3b spec
// §2.8, R10). GET /me/api-tokens documents limit's default, 50; left out,
// it stays out, the query empty and the headers and the body as they were.
func TestCheckRequestLeavesAParametersDefaultOut(t *testing.T) {
	c := Load(t)
	req, err := http.NewRequest(http.MethodGet, "http://127.0.0.1/api/v0/me/api-tokens", nil)
	if err != nil {
		t.Fatal(err)
	}
	req.Header.Set("Authorization", "Bearer x")
	header := req.Header.Clone()

	c.CheckRequest(t, req)

	var body []byte
	if req.Body != nil {
		body, _ = io.ReadAll(req.Body)
	}
	if req.URL.RawQuery != "" || !maps.EqualFunc(req.Header, header, slices.Equal) || len(body) != 0 {
		t.Errorf("checked, the request's query is %q, its headers %v, its body %q; want no query, %v and none",
			req.URL.RawQuery, req.Header, body, header)
	}
}

// Nor does it write a body property's default into the body: its bytes,
// what a resend reads (GetBody) and its length stay the body the test
// wrote. The contract's bodies document no default today, and one
// documented later is no reason to send another body. kin-openapi v0.149.0
// writes a body's defaults only where it validates the body itself, as it
// does a 3.0 document's (or a 3.1 schema its JSON Schema 2020 validator
// cannot compile); a 3.1 document's it hands to that validator, which
// writes none. This contract is therefore 3.0: the cell sees the option,
// not the validator's choice.
func TestCheckRequestLeavesABodyPropertysDefaultOut(t *testing.T) {
	c := contractFrom(t, `
openapi: 3.0.3
info: {title: defaults, version: v0}
paths:
  /api/v0/things:
    post:
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              properties:
                name: {type: string}
                kind: {type: string, default: plain}
      responses: {'204': {description: created}}
`)
	const sent = `{"name":"a"}`
	req, err := http.NewRequest(http.MethodPost, "http://127.0.0.1/api/v0/things", strings.NewReader(sent))
	if err != nil {
		t.Fatal(err)
	}
	req.Header.Set("Content-Type", "application/json")

	c.CheckRequest(t, req)

	body, _ := io.ReadAll(req.Body)
	resend, err := req.GetBody()
	if err != nil {
		t.Fatal(err)
	}
	again, _ := io.ReadAll(resend)
	if string(body) != sent || string(again) != sent || req.ContentLength != int64(len(sent)) {
		t.Errorf("checked, the request's body is %q, resent %q, of length %d; want %q, of %d", body, again, req.ContentLength, sent, len(sent))
	}
}
