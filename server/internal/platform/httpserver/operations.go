package httpserver

import (
	"context"
	"net/http"
	"net/url"

	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver/paramshape"
)

// Operations registers the operations of one module on the router, each
// behind the check of its parameters (package paramshape). A module's
// generated code registers on it: StdHTTPServerOptions.BaseRouter.
//
// The check is here, not among the per-route middlewares, because the
// generated code binds the parameters before it calls the first middleware:
// it would have dropped or misread what the check refuses. So a request
// whose parameters break the API description is told so before the
// authentication, as one whose parameters do not bind is (APIErrors.BadRequest).
type Operations struct {
	router *Router
	params paramshape.Table
	errors APIErrors
}

// Operations registers on router the operations of the module whose
// generated paramshape table is params.
func (a *API) Operations(router *Router, params paramshape.Table) Operations {
	return Operations{router: router, params: params, errors: a.Errors}
}

// HandleFunc registers handler for pattern behind the check of its
// parameters: 400 or 422 for a request that breaks the API description;
// the others go on with their query in the context (QueryFrom).
func (o Operations) HandleFunc(pattern string, handler func(http.ResponseWriter, *http.Request)) {
	o.router.HandleFunc(pattern, func(w http.ResponseWriter, r *http.Request) {
		query, err := o.params.Check(r)
		if err != nil {
			o.errors.Write(w, r, err)
			return
		}
		handler(w, r.WithContext(context.WithValue(r.Context(), queryKey{}, query)))
	})
}

// ServeHTTP dispatches the request on the router: the generated code's
// ServeMux interface asks for it.
func (o Operations) ServeHTTP(w http.ResponseWriter, r *http.Request) { o.router.ServeHTTP(w, r) }

type queryKey struct{}

// QueryFrom returns the decoded query of an operation's request, which has
// only parameters the operation takes: for the operations that pass their
// filters on as they were given. Nil outside an operation.
func QueryFrom(ctx context.Context) url.Values {
	query, _ := ctx.Value(queryKey{}).(url.Values)
	return query
}
