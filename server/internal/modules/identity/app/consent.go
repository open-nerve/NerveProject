package app

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"slices"
	"strings"
	"time"
	"uuid"

	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// ConsentTargets applies the released catalog and native eligibility per
// target. No resource or actor supplied by a client constitutes eligibility.
type ConsentTargets interface {
	EffectiveTools(ConsentWorkspace, string) []ConnectionTool
	ListConsentTargets(context.Context, uuid.UUID, string) ([]ConsentWorkspace, []ConsentRight, error)
	ProtectConsentTarget(context.Context, uuid.UUID, uuid.UUID) error
}

type ConsentChoice struct {
	AllProjects, FutureRead, KeepExisting bool
	Name                                  string
	Persistent                            bool
	Projects                              []uuid.UUID
	ReplaceID                             *uuid.UUID
	ReplaceVersion                        *int64
	Rights                                []string
	Snapshot                              string
	WorkspaceID                           uuid.UUID
}

type ConsentProject struct {
	Timezone         string
	ID               uuid.UUID
	Identifier, Name string
	OwnOnly          bool
	Rights           []string
	Epoch            int64
	CreatedAt        time.Time
}
type ConsentWorkspace struct {
	CreationOnly bool
	Excluded     []uuid.UUID
	Complete     bool
	ID           uuid.UUID
	Name, Slug   string
	Projects     []ConsentProject
	Rights       []string
	Epoch        int64
}
type ConsentRight struct {
	Daily            bool
	Description      string
	Elevated         bool
	Key, Label, Tool string
	Write            bool
}
type ConsentView struct {
	Application, ClientID, Csrf string
	Existing                    []ConnectionSummary
	ExpiresAt                   time.Time
	Multiple                    bool
	Origin, Resource            string
	Rights                      []ConsentRight
	Scope, Snapshot             string
	Targets                     []ConsentWorkspace
	Verified                    bool
}
type ConnectionSummary struct {
	Tools                 []ConnectionTool
	UnavailableReason     string
	Effective             *ConsentWorkspace
	AllProjects           bool
	Application, ClientID string
	CreatedAt, ExpiresAt  time.Time
	FutureRead            bool
	ID                    uuid.UUID
	LastUsedAt            *time.Time
	Name                  string
	Persistent            bool
	Projects              []uuid.UUID
	Rights                []string
	Version               int64
	WorkspaceID           uuid.UUID
}
type ConnectionTool struct {
	Name, Description string
	Actions           []string
}

type Selection struct {
	CreationOnly                        bool
	FutureKeys                          []string
	InteractionDigest                   []byte
	Name, Application, Scope            string
	Epoch                               int64
	AllProjects, FutureRead, Persistent bool
	Rights, WorkspaceRights             []string
}

func RequestScope(request string, allowed []string) (string, bool) {
	if request == "" {
		request = "nerve.read"
	}
	scopes := strings.Split(request, " ")
	seen := map[string]bool{}
	for _, s := range scopes {
		if !slices.Contains([]string{"nerve.read", "nerve.collaborate", "nerve.delegate"}, s) || seen[s] || !slices.Contains(allowed, s) {
			return "", false
		}
		seen[s] = true
	}
	slices.Sort(scopes)
	return strings.Join(scopes, " "), true
}

func digest(value string) []byte {
	sum := sha256.Sum256([]byte(value))
	return sum[:]
}

func nonce() string {
	var raw [32]byte
	rand.Read(raw[:])
	return base64.RawURLEncoding.EncodeToString(raw[:])
}

func (v ConsentView) fingerprint() string {
	// A difference in role limits, membership generation, host or current
	// connections requires a new presentation, even if the choice is the same.
	v.Snapshot, v.Csrf = "", ""
	v.Existing = slices.Clone(v.Existing)
	for i := range v.Existing {
		v.Existing[i].LastUsedAt = nil
	}
	data, err := json.Marshal(v)
	if err != nil {
		return ""
	}
	return base64.RawURLEncoding.EncodeToString(digest(string(data)))
}

func intersect(a, b []string) []string {
	m := make(map[string]bool, len(b))
	for _, key := range b {
		m[key] = true
	}
	out := []string{}
	for _, key := range a {
		if m[key] {
			out = append(out, key)
		}
	}
	return out
}

func unique[T comparable](values []T) bool {
	m := make(map[T]bool, len(values))
	for _, v := range values {
		if m[v] {
			return false
		}
		m[v] = true
	}
	return true
}

func (v ConsentView) selectLimits(c ConsentChoice) (Selection, []DelegatedProjectLimit, error) {
	deny := func() (Selection, []DelegatedProjectLimit, error) { return Selection{}, nil, shared.Forbidden() }
	if v.Snapshot == "" || v.Snapshot != c.Snapshot || strings.TrimSpace(c.Name) == "" || len([]rune(c.Name)) > 80 ||
		c.AllProjects != (len(c.Projects) == 0) || c.FutureRead && !c.AllProjects || !unique(c.Projects) || !unique(c.Rights) ||
		len(c.Rights) == 0 || c.KeepExisting && !v.Multiple {
		return deny()
	}
	var w ConsentWorkspace
	for _, t := range v.Targets {
		if t.ID == c.WorkspaceID {
			w = t
			break
		}
	}
	if w.ID == uuid.Nil() || w.Epoch < 1 {
		return deny()
	}
	out := Selection{Name: strings.TrimSpace(c.Name), Application: v.Application, Scope: v.Scope, Epoch: w.Epoch,
		AllProjects: c.AllProjects, FutureRead: c.FutureRead, Persistent: c.Persistent, Rights: slices.Clone(c.Rights)}
	available := map[string]bool{}
	futureSeen := map[string]bool{}
	var ls []DelegatedProjectLimit
	if c.AllProjects {
		out.WorkspaceRights = consentKeys(w.Rights, c.Rights)
		for _, key := range out.WorkspaceRights {
			available[key] = true
		}
	}
	for _, p := range w.Projects {
		if !c.AllProjects && !slices.Contains(c.Projects, p.ID) {
			continue
		}
		rights := consentKeys(p.Rights, c.Rights)
		for _, key := range rights {
			if c.FutureRead && !futureSeen[key] && strings.HasPrefix(key, "R.") {
				futureSeen[key] = true
				out.FutureKeys = append(out.FutureKeys, key)
			}
			available[key] = true
		}
		ls = append(ls, DelegatedProjectLimit{ProjectID: p.ID, MembershipEpoch: p.Epoch, OwnOnly: p.OwnOnly, Rights: rights})
	}
	if !c.AllProjects && len(ls) != len(c.Projects) {
		return deny()
	}
	var contextOK, readOK bool
	for _, key := range c.Rights {
		if !available[key] || !slices.ContainsFunc(v.Rights, func(r ConsentRight) bool { return r.Key == key }) {
			return deny()
		}
		contextOK = contextOK || strings.HasPrefix(key, "C.")
		readOK = readOK || strings.HasPrefix(key, "R.")
	}
	if w.CreationOnly {
		if len(w.Projects) > 0 || !c.AllProjects || c.FutureRead || c.Persistent || len(c.Rights) != 4 ||
			!slices.Contains(c.Rights, "A.create_workspace") || !slices.Contains(c.Rights, "C.receipt") || !slices.Contains(c.Rights, "C.key") || !slices.Contains(c.Rights, "C.resume") {
			return deny()
		}
		out.CreationOnly = true
	} else if !contextOK || !readOK || slices.Contains(c.Rights, "A.create_workspace") {
		return deny()
	}
	return out, ls, nil
}

// A selected action grants its current input fields on this target only.
// New fields must not be inferred from an older stored action name.
func consentKeys(keys, selected []string) []string {
	var result []string
	for _, key := range keys {
		action, _, _ := strings.Cut(key, ":")
		action, _, _ = strings.Cut(action, "@")
		if slices.Contains(selected, action) {
			result = append(result, key)
		}
	}
	return result
}

type browserLocator struct{}

func WithBrowser(ctx context.Context, raw string) context.Context {
	return context.WithValue(ctx, browserLocator{}, digest(raw))
}
func Browser(ctx context.Context) []byte { b, _ := ctx.Value(browserLocator{}).([]byte); return b }

const BrowserCookie = "__Host-nerve-agents"

func NewLocator() string { return nonce() }
func ValidLocator(raw string) bool {
	if len(raw) != 43 {
		return false
	}
	b, err := base64.RawURLEncoding.Strict().DecodeString(raw)
	return err == nil && len(b) == 32
}
