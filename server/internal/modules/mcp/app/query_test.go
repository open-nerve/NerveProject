package app

import (
	"crypto/aes"
	"crypto/cipher"
	"testing"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/mcp/domain"
)

type testBox struct{ a cipher.AEAD }

func (b testBox) Seal(data, aad []byte) []byte          { return b.a.Seal(nil, nil, data, aad) }
func (b testBox) Open(data, aad []byte) ([]byte, error) { return b.a.Open(nil, nil, data, aad) }
func querySample(t *testing.T) Query {
	t.Helper()
	block, err := aes.NewCipher(make([]byte, 32))
	if err != nil {
		t.Fatal(err)
	}
	a, err := cipher.NewGCMWithRandomNonce(block)
	if err != nil {
		t.Fatal(err)
	}
	return Query{Authorization: Authorization{Delegation: domain.Delegation{Binding: domain.Binding{User: uuid.NewV7(), Grant: uuid.NewV7(), Connection: uuid.NewV7(), Workspace: uuid.NewV7(), Version: 1, Client: "studio", Issuer: "https://app", Resource: "https://app/api/mcp"}, Epoch: 1}},
		Box: testBox{a}, Now: time.Now(), Projects: []Project{{ID: uuid.NewV7(), Identifier: "WEB", Keys: domain.Choices{"R.issue": true}}}}
}
func TestBoundReferenceAndCursor(t *testing.T) {
	q := querySample(t)
	id, p := uuid.NewV7(), q.Projects[0].ID
	ref := q.Ref("issue", p, id)
	cursor := q.Cursor("activity", []string{"page", "2"})
	if project, target, ok := q.Resolve("issue", ref); !ok || project != p || target != id {
		t.Fatal("lost original parent")
	}
	if _, _, ok := q.Resolve("project", ref); ok {
		t.Fatal("wrong kind")
	}
	var x []string
	if q.Resume("comments", cursor, &x) || !q.Resume("activity", cursor, &x) || len(x) != 2 {
		t.Fatal("wrong section")
	}
	for _, change := range []func(*Query){
		func(q *Query) { q.Version++ }, func(q *Query) { q.Client += "x" }, func(q *Query) { q.Connection = uuid.NewV7() }, func(q *Query) { q.User = uuid.NewV7() }, func(q *Query) { q.Grant = uuid.NewV7() }, func(q *Query) { q.Epoch++ }, func(q *Query) { q.Now = q.Now.Add(time.Hour) }, func(q *Query) { q.Workspace = uuid.NewV7() },
	} {
		other := q
		change(&other)
		if _, _, ok := other.Resolve("issue", ref); ok || other.Resume("activity", cursor, &x) {
			t.Fatal("changed binding retained old reference")
		}
	}
	q.Projects[0].OwnOnly = true
	if q.Resume("activity", cursor, &x) {
		t.Fatal("continued after a visibility change")
	}
}

func TestManagementCursorScope(t *testing.T) {
	t.Parallel()
	q := querySample(t)
	q.AllProjects = true
	q.WorkspaceKeys = map[string]bool{"H.test": true}
	cursor := q.Cursor("tools", 12)
	var n int
	if !q.Resume("tools", cursor, &n) || n != 12 {
		t.Fatal("initial cursor")
	}
	q.AllProjects = false
	if q.Resume("tools", cursor, &n) {
		t.Fatal("workspace coverage change")
	}
	q.AllProjects = true
	delete(q.WorkspaceKeys, "H.test")
	if q.Resume("tools", cursor, &n) {
		t.Fatal("workspace demotion")
	}
}
