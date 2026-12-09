package apitest

import (
	"maps"
	"slices"

	"github.com/getkin/kin-openapi/openapi3"
)

// deliveryHeaders are the headers each delivery of a webhook carries (M8
// design 3.4).
var deliveryHeaders = []string{"X-Nerve-Event", "X-Nerve-Delivery", "X-Nerve-Signature"}

// outbound checks an item of the webhooks: root, a request nerve posts to
// a receiver and no operation of nerve's (M8 P2c spec §2.6, R3): a post
// alone, tagged webhook; security written as [], as nerve asks for no
// credential: under the root's default bearer an item that left it out
// would ask for a token (M8 P3b spec §2.5); neither problem codes nor an
// operationId; the delivery headers, each required; a required body of
// application/json alone whose schema is a $ref to its envelope, a component
// closedObject checks; and a 2XX answer alone.
func (r *ruleCheck) outbound(where string, item *openapi3.PathItem) {
	op := item.Post
	if ops := item.Operations(); op == nil || len(ops) != 1 {
		r.report(where, "has %q; want a post alone", slices.Sorted(maps.Keys(ops)))
	}
	if op == nil {
		return
	}
	if op.Security == nil {
		r.report(where, "declares no security; a delivery asks for no credential: write []")
	} else if len(*op.Security) > 0 {
		r.report(where, "declares security; a delivery asks for no credential: write []")
	}
	if _, present := op.Extensions[problemCodesKey]; present {
		r.report(where, "has %s, which only nerve's operations answer", problemCodesKey)
	}
	if op.OperationID != "" {
		r.report(where, "has operationId %q, which only nerve's operations have", op.OperationID)
	}
	if !slices.Equal(op.Tags, []string{"webhook"}) {
		r.report(where, "tags = %q, want [webhook]", op.Tags)
	}
	for _, name := range deliveryHeaders {
		if p := op.Parameters.GetByInAndName("header", name); p == nil || !p.Required {
			r.report(where, "does not require the header %s", name)
		}
	}
	for _, p := range op.Parameters {
		r.parameter(where+" parameters/"+p.Value.Name, p)
	}
	if body := op.RequestBody; body == nil || !body.Value.Required || len(body.Value.Content) != 1 ||
		body.Value.Content["application/json"] == nil || body.Value.Content["application/json"].Schema.Ref == "" {
		r.report(where, "has no required requestBody of application/json alone whose schema is a $ref to its envelope")
	}
	responses := op.Responses.Map()
	statuses := slices.Sorted(maps.Keys(responses))
	if !slices.Equal(statuses, []string{"2XX"}) {
		r.report(where, "answers %q; want 2XX alone", statuses)
	}
	for _, status := range statuses {
		r.response(where+" responses/"+status, responses[status])
	}
}
