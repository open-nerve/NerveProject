package transport

import (
	"testing"
)

func TestToolReplyIsProtocolIndependent(t *testing.T) {
	body, err := toolOutput(ToolRequest{Name: "get_context"}, ToolReply{Text: "review", Structured: map[string]any{"code": "target_not_found"}, IsError: true, Branch: "detail", Right: "R.issue", Code: "target_not_found"})
	if err != nil || body["isError"] != true || body["structuredContent"] == nil || body["content"] == nil || len(body) != 3 {
		t.Fatal("call must expose only public result fields")
	}
	list, err := toolOutput(ToolRequest{List: true}, ToolReply{NextCursor: "cursor"})
	if err != nil || list["tools"] == nil || list["nextCursor"] != "cursor" || len(list) != 2 {
		t.Fatal("list result")
	}
	if _, err := toolOutput(ToolRequest{Name: "get_context"}, ToolReply{}); err == nil {
		t.Fatal("empty callback reply masked as success")
	}
}
