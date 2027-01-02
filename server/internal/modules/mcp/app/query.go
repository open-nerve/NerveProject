package app

import (
	"encoding/base64"
	"encoding/binary"
	"encoding/json"
	"strings"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/modules/mcp/domain"
)

// Query contains the ceiling for a single authenticated request. The adapter
// only supplies Args, Tool and the cursor. No client sets the binding.
type Query struct {
	choiceDeadline time.Time
	Language       string
	GrantExpiresAt time.Time
	Persistent     bool
	AllProjects    bool
	WorkspaceKeys  domain.Choices
	Excluded       []uuid.UUID
	Authorization
	Now                                      time.Time
	Slug, Name, Alias, Timezone, Tool, Right string
	Args                                     map[string]any
	Projects                                 []Project
	unfiltered                               []Project
	Box                                      ReferenceBox
	Catalog                                  domain.Catalog
}

// Text selects a server-authored template before user values are inserted.
// Authenticated requests carry the account profile language. An unset
// language preserves the original wording for non-protocol callers.
func (q Query) Text(zh, en string) string {
	if q.Language == "en" {
		return en
	}
	return zh
}

type Project struct {
	ID                         uuid.UUID
	Identifier, Name, Timezone string
	OwnOnly                    bool
	Epoch                      int64
	Keys                       domain.Choices
}

func (q Query) Allowed(right string) []Project {
	var out []Project
	for _, p := range q.Projects {
		if p.Keys[right] {
			out = append(out, p)
		}
	}
	return out
}

// Project accepts a precise stored identifier or an issued reference.
// Names are not unique. Never reinterpret a broken reference as a name.
func (q Query) Project(input, right string) (Project, bool) {
	var id uuid.UUID
	if strings.HasPrefix(input, "ref_") {
		var ok bool
		var parent uuid.UUID
		parent, id, ok = q.Resolve("project", input)
		if !ok || parent != id {
			return Project{}, false
		}
	}
	var match Project
	for _, p := range q.Allowed(right) {
		if p.ID == id || id == uuid.Nil() && p.Identifier == strings.ToUpper(input) && input != "" {
			if match.ID != uuid.Nil() {
				return Project{}, false
			}
			match = p
		}
	}
	return match, match.ID != uuid.Nil()
}

// ReferenceBox uses the identity module's purpose-separated sealer.
type ReferenceBox interface {
	Seal(plaintext, additionalData []byte) []byte
	Open(sealed, additionalData []byte) ([]byte, error)
}

// A reference identifies an object. A continuation is also bound to the
// effective visibility and allowed fields at the start of the listing.
func (q Query) associated(kind string, continuation bool) []byte {
	var scope []Project
	if continuation {
		scope = q.Projects
		if q.unfiltered != nil {
			scope = q.unfiltered
		}
	}
	parts := []any{"mcp/v1", q.Binding, q.Epoch, kind, continuation, scope}
	if continuation {
		parts = append(parts, q.AllProjects, q.WorkspaceKeys, q.Excluded)
	}
	aad, _ := json.Marshal(parts)
	return aad
}

func (q Query) encode(kind string, data []byte, continuation bool) string {
	return q.encodeUntil(kind, data, continuation, q.Now.Add(15*time.Minute))
}
func (q Query) encodeUntil(kind string, data []byte, continuation bool, deadline time.Time) string {
	if q.Box == nil || kind == "" || len(data) > 24576 {
		return ""
	}

	plain := binary.BigEndian.AppendUint64(nil, uint64(deadline.Unix()))
	sealed := q.Box.Seal(append(plain, data...), q.associated(kind, continuation))
	return base64.RawURLEncoding.EncodeToString(sealed)
}
func (q Query) decode(kind, raw string, continuation bool) ([]byte, bool) {
	if q.Box == nil || kind == "" || len(raw) > 33000 || strings.ContainsAny(raw, "\r\n") {
		return nil, false
	}
	sealed, err := base64.RawURLEncoding.Strict().DecodeString(raw)
	if err != nil || len(sealed) < 8 {
		return nil, false
	}
	plain, err := q.Box.Open(sealed, q.associated(kind, continuation))
	if err != nil || len(plain) <= 8 || int64(binary.BigEndian.Uint64(plain)) <= q.Now.Unix() {
		return nil, false
	}
	return plain[8:], true
}
func (q Query) Ref(kind string, project, id uuid.UUID) string {
	if id == uuid.Nil() {
		return ""
	}
	token := q.encode(kind, append(project[:], id[:]...), false)
	if token == "" {
		return ""
	}
	return "ref_" + token
}
func (q Query) Resolve(kind, raw string) (project, id uuid.UUID, ok bool) {
	encoded, ok := strings.CutPrefix(raw, "ref_")
	if !ok {
		return
	}
	v, ok := q.decode(kind, encoded, false)
	if !ok || len(v) != 32 {
		return project, id, false
	}
	copy(project[:], v[:16])
	copy(id[:], v[16:])
	if kind == "project_lead" {
		return project, id, q.AllProjects && q.WorkspaceKeys["J.directory"] && project == q.Workspace && project != uuid.Nil()
	}
	if project != uuid.Nil() {
		for _, p := range q.Projects {
			if p.ID == project {
				return project, id, true
			}
		}
		return uuid.Nil(), uuid.Nil(), false
	}
	return project, id, true
}
func (q Query) Cursor(kind string, v any) string {
	b, err := json.Marshal(v)
	if err != nil {
		return ""
	}
	return q.encode(kind, b, true)
}
func (q Query) Resume(kind, raw string, dst any) bool {
	b, ok := q.decode(kind, raw, true)
	return ok && json.Unmarshal(b, dst) == nil
}

type Next struct {
	Tool      string         `json:"tool"`
	Arguments map[string]any `json:"arguments"`
}
type Answer struct {
	choice     *choiceSlot
	References []uuid.UUID    `json:"-"`
	Status     string         `json:"status"`
	Summary    string         `json:"summary"`
	Code       string         `json:"code,omitempty"`
	Data       map[string]any `json:"data,omitempty"`
	Next       *Next          `json:"next,omitempty"`
	Truncated  bool           `json:"truncated"`
	Written    bool           `json:"written"`
}

func Success(summary string, data map[string]any) Answer {
	return Answer{Status: "ok", Summary: summary, Data: data}
}
func (q Query) Missing() Answer {
	return Answer{Status: "failed", Summary: q.Text(
		"未找到可访问的目标。请核对项目、完整编号或重新选择。",
		"No accessible target found. Check the project and full issue key or select again.",
	), Code: "not_found"}
}
func Invalid(code, summary string) Answer {
	return Answer{Status: "needs_input", Code: code, Summary: summary}
}
