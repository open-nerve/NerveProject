package domain

import (
	"strings"
	"testing"
	"time"
)

func TestOperationBoundaries(t *testing.T) {
	now := time.Unix(1000, 0)
	for _, tc := range []struct {
		preview, approval bool
		key, status       string
		execute           bool
	}{
		{true, true, "a", "previewed", false}, {true, false, "", "previewed", false},
		{false, false, "", "prepared", false}, {false, true, "a", "approval_required", false}, {false, false, "a", "prepared", true},
	} {
		status, begin := BeginOperation(tc.preview, tc.approval, tc.key)
		if status != tc.status || begin != tc.execute {
			t.Fatal("entry", tc, status, begin)
		}
	}
	for _, status := range strings.Fields("previewed prepared pending partial unknown approval_required failed ok unchanged needs_input") {
		state := OperationState{Status: status, Expires: now.Add(time.Minute)}
		if state.CanClaim(now) != (status == "prepared" || status == "partial") || state.CanClaim(state.Expires) {
			t.Fatalf("claim %s", status)
		}
		state.NeedsApproval = true
		if state.CanClaim(now) {
			t.Fatal("missing approval")
		}
		state.ApprovalUntil = now
		if state.CanClaim(now) {
			t.Fatal("stale approval")
		}
	}
	for _, key := range []string{"", strings.Repeat("a", 65), "a b", "test\n", "密钥", "a@b.com"} {
		if ValidRequestKey(key) {
			t.Fatal("accepted invalid key")
		}
	}
	if !ValidRequestKey("follow-WEB42_1.0") || !ValidRequestKey(strings.Repeat("x", 64)) {
		t.Fatal("ordinary short key denied")
	}
}
func TestReceiptCannotBeEditedOrExecuted(t *testing.T) {
	for _, tool := range Inventory() {
		if tool.Phase != 4 {
			continue
		}
		for _, b := range tool.Branches {
			if b.ValidInput(map[string]any{"operation_ref": "op", "execute": true}) || b.ValidInput(map[string]any{"operation_ref": "op", "issue": "WEB-42"}) {
				t.Fatal(b.Right)
			}
		}
	}
}

func TestIssueCatalogSafety(t *testing.T) {
	c := IssueCatalog()
	keys := c.Choices()
	names := func() []string {
		var out []string
		for _, tool := range c.Project(keys, false) {
			out = append(out, tool.Name)
		}
		return out
	}
	if len(names()) != 17 {
		t.Fatal(names())
	}
	find := func(right string) *Branch {
		for _, tool := range c.Project(keys, false) {
			for _, b := range tool.Branches {
				if b.Right == right {
					return &b
				}
			}
		}
		return nil
	}
	if find("D.add").Input["attachment_refs"].Kind != "" || find("P.link") != nil || find("W.update").Input["comment"].Kind == "" {
		t.Fatal("wrong release")
	}
	delete(keys, "D.add")
	delete(keys, "X.issue")
	delete(keys, "X.assignees_replace")
	if find("W.delete") != nil || find("W.update").Input["comment"].Kind != "" || find("W.update").Input["changes"].Fields["assignees_replace"].Kind != "" {
		t.Fatal("borrowed effects")
	}
	delete(keys, "C.resume")
	if find("W.update") != nil || find("C.receipt") == nil {
		t.Fatal("unrecoverable write")
	}
}
