package app

import (
	"testing"
	"uuid"
)

func TestDetailIssueReferenceAndLinks(t *testing.T) {
	q := querySample(t)
	q.Slug = "acme"
	p, id := q.Projects[0].ID, uuid.NewV7()
	ref := q.Ref("issue", p, id)
	for _, raw := range []string{ref, q.Issuer + "/acme/projects/" + p.String() + "/issues/" + id.String(), q.Issuer + "/acme/projects/" + p.String() + "/archives/issues/" + id.String()} {
		got, ok := q.detailLocator(raw)
		if !ok || got.ID != id || got.Project != p || got.Key != "" {
			t.Fatal("unresolved stable target")
		}
	}
	if got, ok := q.detailLocator(q.Issuer + "/acme/browse/%C4%B0-1"); !ok || got.Key != "İ-1" {
		t.Fatal("number link")
	}
	for _, bad := range []string{q.Ref("comment", p, id), q.Issuer + "/acme/browse/I-1?next=1", q.Issuer + "/foreign/browse/I-1", "https://other/acme/browse/I-1", q.Issuer + "/acme/projects/" + p.String() + "/issues/" + id.String() + "#frag", q.Issuer + "/acme/projects/" + p.String() + "/issues/" + id.String() + "/more", q.Issuer + "/acme/browse/%2Fescape"} {
		if _, ok := q.detailLocator(bad); ok {
			t.Error("accepted a wrong site, path, or purpose")
		}
	}
	q.Version++
	if _, ok := q.detailLocator(ref); ok {
		t.Fatal("reference survived a replacement")
	}
}
