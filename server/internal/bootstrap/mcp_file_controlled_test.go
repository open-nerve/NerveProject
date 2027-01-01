package bootstrap

import (
	"testing"

	assetdomain "github.com/open-nerve/NerveProject/server/internal/modules/asset/domain"
	"github.com/open-nerve/NerveProject/server/internal/modules/identity"
)

// A different login or PAT for the same user can access the ordinary upload
// API. It cannot finish a file reserved for a specific approval.
func TestMCPFileHandoffRejectsOrdinaryConfirmation(t *testing.T) {
	t.Parallel()
	e := newExchangeRig(t)
	w := e.world
	issue := w.newWorkItem(t)
	d := e.delegateIssues(t, "alice", nil)
	_, ctx, id, proof := d.approveAs(t, "attach_file", fileInput("WEB-1", "attachment"))
	result, err := d.service.HandoffApproval(ctx, id, proof, identity.HandoffInput{File: &identity.HandoffFile{Name: "small.txt", ContentType: "text/plain", Size: 5}})
	if err != nil || result.Upload == nil {
		t.Fatal("expected upload reservation")
	}
	reservation, err := e.composition.fileLedger().ReservedFile(ctx, id)
	if err != nil {
		t.Fatal(err)
	}
	signed := assetdomain.SignedRequest{Method: "PUT", URL: result.Upload.URL, ExpiresAt: result.Upload.ExpiresAt, Headers: map[string]string{}}
	for _, h := range result.Upload.Headers {
		signed.Headers[h.Name] = h.Value
	}
	assetRequest(t, w.base, signed, "hello", 204)
	w.tokens["personal"] = createPAT(t, w.contract, w.base, w.tokens["alice"]).Token
	for _, credential := range []string{"personal", "alice"} {
		assetAPICall(t, w, credential, "POST", completeAssetPath(reservation.TargetID), `{}`, 409)
	}
	var untouched bool
	err = w.pool.QueryRow(ctx, `SELECT NOT is_uploaded AND bound_at IS NULL AND deleted_at IS NULL AND storage_metadata->'candidates'='[]'::jsonb FROM file_assets WHERE id=$1`, reservation.TargetID).Scan(&untouched)
	if err != nil || !untouched || attachmentActivityCount(t, w, issue) != 0 {
		t.Fatal("ordinary complete changed the reserved asset")
	}
	completed, err := d.service.HandoffApproval(ctx, id, proof, identity.HandoffInput{Complete: true})
	if err != nil || completed.Status != "bound" || attachmentActivityCount(t, w, issue) != 1 {
		t.Fatal("only the original approval can complete this upload")
	}
}
