package bootstrap

import (
	"net/http"
	"testing"

	"github.com/open-nerve/NerveProject/server/internal/platform/postgres/pgtest"
)

// A change whose COMMIT got no answer is answered 503 outcome_unknown, not
// as a failure nor as busy: the client is told to read again, and at no time
// to send it again. A change that PostgreSQL refuses at its COMMIT was not
// made, and is a failure as any other: 500.
func TestAChangeWhoseCommitGotNoAnswerIsAnOutcomeUnknown(t *testing.T) {
	t.Parallel()
	w := newIssueWorld(t)
	item := w.newWorkItem(t)
	if _, err := w.pool.Exec(pgtest.Soon(t), `CREATE FUNCTION at_commit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
			IF NEW.name = 'Cut off' THEN PERFORM pg_terminate_backend(pg_backend_pid()); END IF;
			IF NEW.name = 'Refused' THEN RAISE EXCEPTION 'refused at the commit'; END IF;
			RETURN NULL;
		END $$;
		CREATE CONSTRAINT TRIGGER at_commit AFTER UPDATE ON issues DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION at_commit()`); err != nil {
		t.Fatal(err)
	}
	for name, want := range map[string]struct {
		status int
		body   string
	}{
		"Cut off": {http.StatusServiceUnavailable, `{"status":503,"code":"outcome_unknown","title":"Service Unavailable",` +
			`"detail":"The change may have been saved: nerve got no answer from its database. Read it again before you send it again."}`},
		"Refused": {http.StatusInternalServerError, `{"status":500,"code":"internal_error","title":"Internal Server Error"}`},
		"Mend":    {http.StatusOK, ""},
	} {
		req := newRequest(t, http.MethodPatch, w.base+"/api/v0/issues/"+item.String(), w.tokens["bob"], []byte(`{"name":"`+name+`"}`))
		res, body := send(t, req)
		w.contract.CheckResponse(t, req, res)
		if res.StatusCode != want.status || want.body != "" && string(body) != want.body+"\n" || res.Header.Get("Retry-After") != "" {
			t.Errorf("renamed %s = %d %s, Retry-After %q; want %d %s and none", name, res.StatusCode, body, res.Header.Get("Retry-After"), want.status, want.body)
		}
	}
}
