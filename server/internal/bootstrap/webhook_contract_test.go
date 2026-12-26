package bootstrap

import (
	"bytes"
	"encoding/json"
	"fmt"
	"maps"
	"reflect"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/getkin/kin-openapi/openapi3"
	"github.com/oapi-codegen/nullable"

	issuegen "github.com/open-nerve/NerveProject/server/internal/modules/issue/adapter/http/gen"
	planninggen "github.com/open-nerve/NerveProject/server/internal/modules/planning/adapter/http/gen"
	projectgen "github.com/open-nerve/NerveProject/server/internal/modules/project/adapter/http/gen"
	"github.com/open-nerve/NerveProject/server/internal/modules/webhook"
	webhookdomain "github.com/open-nerve/NerveProject/server/internal/modules/webhook/domain"
	"github.com/open-nerve/NerveProject/server/internal/platform/apidoc"
	"github.com/open-nerve/NerveProject/server/internal/platform/httpserver/apigen"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// webhookShapes are the payload's shapes that are a read shape less the
// fields that depend on the reader or are signed (M8 design 3.2, M8 P2c
// spec §2.6, R2), each written out, not an allOf of its closed read shape.
var webhookShapes = []struct {
	shape, read string
	less        []string
}{
	{"WebhookIssue", "IssueDetail", []string{"is_subscribed", "sub_issues_count"}},
	{"WebhookProject", "Project", []string{"member_role", "sort_order", "cover_image_url", "cover_image_url_expires_at"}},
}

// webhookEnvelopes are the envelope the deliveries of each kind post and
// its data's two shapes, the resource rendered and gone (M8 P2c spec
// §2.6); a test delivery, of no kind, has its own envelope.
var webhookEnvelopes = map[webhookdomain.Kind]struct{ envelope, rendered, gone string }{
	webhookdomain.KindIssue:        {"WebhookIssueEvent", "WebhookIssue", "WebhookGone"},
	webhookdomain.KindIssueComment: {"WebhookIssueCommentEvent", "IssueComment", "WebhookCommentGone"},
	webhookdomain.KindCycle:        {"WebhookCycleEvent", "Cycle", "WebhookGone"},
	webhookdomain.KindModule:       {"WebhookModuleEvent", "Module", "WebhookGone"},
	webhookdomain.KindProject:      {"WebhookProjectEvent", "WebhookProject", "WebhookProjectGone"},
	"":                             {envelope: "WebhookPingEvent"},
}

// The payload's work item and project are their read shapes less the fields
// that depend on the reader or are signed, and nothing else (M8 design 3.2,
// M8 P2c spec §2.6): the same properties, required and schema of each
// property but for the descriptions, which say what a webhook gives (its
// parent_id is never hidden from a reader). A change to one shape and not
// the other is red.
func TestWebhookContractShapesAreTheReadShapesLessTheReadersFields(t *testing.T) {
	t.Parallel()
	schemas := bundledContract(t).Components.Schemas
	for _, s := range webhookShapes {
		if schemas[s.shape] == nil || schemas[s.read] == nil {
			t.Errorf("the contract has %s: %t, %s: %t; want both", s.shape, schemas[s.shape] != nil, s.read, schemas[s.read] != nil)
			continue
		}
		got, want := schemaForm(t, schemas[s.shape]), schemaForm(t, schemas[s.read])
		gotProps, wantProps := got["properties"].(map[string]any), want["properties"].(map[string]any)
		delete(got, "properties")
		delete(want, "properties")
		for _, field := range s.less {
			delete(wantProps, field)
		}
		want["required"] = slices.DeleteFunc(want["required"].([]any), func(f any) bool { return slices.Contains(s.less, f.(string)) })
		names := slices.Concat(slices.Collect(maps.Keys(gotProps)), slices.Collect(maps.Keys(wantProps)))
		slices.Sort(names)
		for _, name := range slices.Compact(names) {
			switch g, w := gotProps[name], wantProps[name]; {
			case w == nil:
				t.Errorf("%s has %s, which %s less %q has not", s.shape, name, s.read, s.less)
			case g == nil:
				t.Errorf("%s lacks %s, which %s less %q has", s.shape, name, s.read, s.less)
			case !reflect.DeepEqual(g, w):
				t.Errorf("%s.%s = %v, want %v as %s's", s.shape, name, g, w, s.read)
			}
		}
		if !reflect.DeepEqual(got, want) {
			t.Errorf("%s = %v besides its properties, want %v as %s less %q", s.shape, got, want, s.read, s.less)
		}
	}
}

// The webhooks: root has an item for each external type the domain
// delivers and one for the test delivery, and no other (M8 P2c spec §2.6);
// each posts its kind's envelope, whose type is one of the keys that post
// it; a kind's data is its rendered shape or its gone one, the comment's,
// the cycle's and the module's their read shapes (M8 design 3.2).
func TestWebhookContractRootIsTheCatalog(t *testing.T) {
	t.Parallel()
	doc := bundledContract(t)
	want := slices.Sorted(slices.Values(append(webhook.ExternalTypes(), webhookdomain.TypePing)))
	if got := slices.Sorted(maps.Keys(doc.Webhooks)); !slices.Equal(got, want) {
		t.Errorf("the webhooks: root has %q (%d), want %q (%d)", got, len(got), want, len(want))
	}
	posting := map[string][]string{}
	for _, key := range slices.Sorted(maps.Keys(doc.Webhooks)) {
		got, want := webhookPostedSchema(doc.Webhooks[key]), webhookEnvelopes[webhookdomain.KindOf(key)].envelope
		if got != want {
			t.Errorf("webhooks/%s posts %q, want %s", key, got, want)
		}
		posting[got] = append(posting[got], key)
	}
	for _, kind := range slices.Sorted(maps.Keys(webhookEnvelopes)) {
		e := webhookEnvelopes[kind]
		envelope := doc.Components.Schemas[e.envelope]
		if envelope == nil || envelope.Value.Properties["type"] == nil || envelope.Value.Properties["data"] == nil {
			t.Errorf("the contract has no %s with a type and data", e.envelope)
			continue
		}
		var types []string
		for _, v := range envelope.Value.Properties["type"].Value.Enum {
			types = append(types, v.(string))
		}
		if slices.Sort(types); !slices.Equal(types, posting[e.envelope]) {
			t.Errorf("%s's type is one of %q, want %q, the keys that post it", e.envelope, types, posting[e.envelope])
		}
		if kind == "" {
			continue
		}
		var data []string
		for _, alt := range envelope.Value.Properties["data"].Value.AnyOf {
			data = append(data, strings.TrimPrefix(alt.Ref, "#/components/schemas/"))
		}
		if want := []string{e.rendered, e.gone}; !slices.Equal(data, want) {
			t.Errorf("%s's data is any of %q, want %q", e.envelope, data, want)
		}
	}
}

// What the domain sends each type's envelope takes, with either data: the
// resource rendered (its read shape's JSON less the fields of webhookShapes)
// or gone (GoneData); with changes in each form a rule gives, a side that
// is none left out, or none; by an account or the system; and the test
// delivery's (M8 P2c spec §2.5, §2.6). The description nerve gives out takes
// each with properties nerve may add later, too, and so does its shape of
// the resource alone: in an envelope the open shape of one gone would take
// what that refuses. What the domain never sends the envelopes refuse: a
// reader's fields, another kind's data or type, an unknown key in a change,
// a test delivery's body as an event's and the other way.
func TestWebhookContractTakesWhatTheDomainSends(t *testing.T) {
	t.Parallel()
	doc := bundledContract(t)
	public, err := openapi3.NewLoader().LoadFromData(apidoc.OpenAPI())
	if err != nil {
		t.Fatal(err)
	}
	rendered, read := webhookRenderedSamples(t)
	actor, other, state := webhookSampleID(3), webhookSampleID(8), webhookSampleID(9)
	changes := []webhookdomain.Change{{Field: "priority", OldValue: new("low"), NewValue: new("high")},
		{Field: "start_date", NewValue: new("2026-03-01")}, {Field: "state", OldID: &state, NewID: &other},
		{Field: "parent", OldID: &other}, {Field: "description"}}
	body := func(typ string, actor *uuid.UUID, data []byte) []byte {
		e := webhookdomain.External{ID: webhookSampleID(1), Type: typ, OccurredAt: time.Date(2026, 3, 4, 5, 6, 7, 0, time.UTC),
			WorkspaceID: webhookSampleID(2), ActorID: actor, Resource: webhookdomain.Resource{Kind: webhookdomain.KindOf(typ), ID: webhookSampleID(4)}}
		if strings.HasSuffix(typ, ".updated") {
			e.Changes = changes
		}
		b, err := webhookdomain.Envelope(e, data)
		if err != nil {
			t.Fatalf("Envelope(%s, %s) = %v", typ, data, err)
		}
		return b
	}
	for _, typ := range append(webhook.ExternalTypes(), webhookdomain.TypePing) {
		kind := webhookdomain.KindOf(typ)
		bodies := [][]byte{body(typ, &actor, webhookdomain.PingData(webhookSampleID(5)))}
		if kind != "" {
			gone := webhookdomain.GoneData(webhookdomain.Resource{Kind: kind, ID: webhookSampleID(4)}, webhookSampleID(6), webhookSampleID(7))
			bodies = [][]byte{body(typ, &actor, rendered[kind]), body(typ, nil, gone)}
		}
		for _, b := range bodies {
			if err := webhookRefusal(doc, webhookEnvelopes[kind].envelope, b); err != nil {
				t.Errorf("%s refuses the domain's %s: %v", webhookEnvelopes[kind].envelope, b, err)
			}
			if more := withMore(t, b); webhookRefusal(public, webhookEnvelopes[kind].envelope, more) != nil {
				t.Errorf("the public description's %s refuses a delivery nerve has added to, %s: %v",
					webhookEnvelopes[kind].envelope, more, webhookRefusal(public, webhookEnvelopes[kind].envelope, more))
			}
		}
	}
	for kind, resource := range rendered {
		more := withMore(t, resource)
		if err := webhookRefusal(public, webhookEnvelopes[kind].rendered, more); err != nil {
			t.Errorf("the public description's %s refuses a resource nerve has added to, %s: %v", webhookEnvelopes[kind].rendered, more, err)
		}
	}
	commentGone := webhookdomain.GoneData(webhookdomain.Resource{Kind: webhookdomain.KindIssueComment, ID: webhookSampleID(4)},
		webhookSampleID(6), webhookSampleID(7))
	unknownKey := bytes.Replace(body("cycle.updated", &actor, rendered[webhookdomain.KindCycle]),
		[]byte(`"field":"priority",`), []byte(`"field":"priority","old":"low",`), 1)
	for _, c := range []struct {
		what, envelope string
		body           []byte
	}{
		{"a work item with its reader's fields", "WebhookIssueEvent", body("issue.updated", &actor, read[webhookdomain.KindIssue])},
		{"a project with its reader's fields and signed cover", "WebhookProjectEvent", body("project.updated", &actor, read[webhookdomain.KindProject])},
		{"a comment gone as a work item's data", "WebhookIssueEvent", body("issue.deleted", nil, commentGone)},
		{"a work item's event as a cycle's", "WebhookCycleEvent", body("issue.created", &actor, rendered[webhookdomain.KindIssue])},
		{"a change with a key no rule gives", "WebhookCycleEvent", unknownKey},
		{"a test delivery as an event", "WebhookIssueEvent", body(webhookdomain.TypePing, &actor, webhookdomain.PingData(webhookSampleID(5)))},
		{"an event as a test delivery", "WebhookPingEvent", body("issue.created", &actor, webhookdomain.PingData(webhookSampleID(5)))},
		{"a test delivery without its requester", "WebhookPingEvent", body(webhookdomain.TypePing, nil, webhookdomain.PingData(webhookSampleID(5)))},
	} {
		if webhookRefusal(doc, c.envelope, c.body) == nil {
			t.Errorf("%s takes %s: %s", c.envelope, c.what, c.body)
		}
	}
}

// withMore is a delivery's body with a property nerve may add later in each
// of its objects, however deep: a project's logo_props holds objects too.
func withMore(t *testing.T, body []byte) []byte {
	t.Helper()
	var envelope any
	if err := json.Unmarshal(body, &envelope); err != nil {
		t.Fatal(err)
	}
	var add func(value any)
	add = func(value any) {
		switch value := value.(type) {
		case map[string]any:
			for _, under := range value {
				add(under)
			}
			value["added_later"] = true
		case []any:
			for _, under := range value {
				add(under)
			}
		}
	}
	add(envelope)
	more, err := json.Marshal(envelope)
	if err != nil {
		t.Fatal(err)
	}
	return more
}

// webhookVector is how the X-Nerve-Signature header's description gives
// the signature's test vector (M8 P2c spec §2.5, §2.6).
var webhookVector = regexp.MustCompile("secret\\s+`(nrv_whs_[^`]+)`,\\s+t\\s+`([0-9]+)`(?s:.*?)`(t=[0-9]+,v1=[0-9a-f]{64})`(?s:.*?)\n    (\\{[^\n]*\\})")

// The test vector the contract documents for receivers is the domain's
// signature (M8 design 3.4, M8 P2c spec §2.5): the secret, the moment and
// the 269 bytes of the body it gives sign as it says.
func TestWebhookContractSignsAsTheDomainDoes(t *testing.T) {
	t.Parallel()
	header := bundledContract(t).Components.Parameters["XNerveSignature"]
	if header == nil {
		t.Fatal("the contract has no XNerveSignature")
	}
	v := webhookVector.FindStringSubmatch(header.Value.Description)
	if v == nil {
		t.Fatalf("XNerveSignature's description gives no test vector: %s", header.Value.Description)
	}
	secs, err := strconv.ParseInt(v[2], 10, 64)
	if got := webhookdomain.Sign(v[1], time.Unix(secs, 0), []byte(v[4])); err != nil || got != v[3] || len(v[4]) != 269 {
		t.Errorf("Sign(%s, %s, %d bytes) = %s, %v; the contract says %s, 269 bytes", v[1], v[2], len(v[4]), got, err, v[3])
	}
}

// bundledContract is api/dist/openapi.yaml, loaded and valid.
func bundledContract(t *testing.T) *openapi3.T {
	t.Helper()
	loader := openapi3.NewLoader()
	doc, err := loader.LoadFromFile("../../../api/dist/openapi.yaml")
	if err == nil {
		err = doc.Validate(loader.Context)
	}
	if err != nil {
		t.Fatal(err)
	}
	return doc
}

// webhookRefusal is why the contract's schema name refuses body, nil when
// it takes it, validated as apitest's CheckSchema validates.
func webhookRefusal(doc *openapi3.T, name string, body []byte) error {
	schema := doc.Components.Schemas[name]
	if schema == nil {
		return fmt.Errorf("the contract has no %s", name)
	}
	var value any
	if err := json.Unmarshal(body, &value); err != nil {
		return err
	}
	return schema.Value.VisitJSON(value, openapi3.MultiErrors(), openapi3.EnableJSONSchema2020())
}

// webhookPostedSchema is the component an item of the webhooks: root
// posts, or none.
func webhookPostedSchema(item *openapi3.PathItem) string {
	if item.Post == nil || item.Post.RequestBody == nil || item.Post.RequestBody.Value == nil {
		return ""
	}
	media := item.Post.RequestBody.Value.Content["application/json"]
	if media == nil || media.Schema == nil {
		return ""
	}
	return strings.TrimPrefix(media.Schema.Ref, "#/components/schemas/")
}

// schemaForm is the schema of ref as JSON, its required sorted and every
// level's description left out: what it takes, not what it says.
func schemaForm(t *testing.T, ref *openapi3.SchemaRef) map[string]any {
	t.Helper()
	raw, err := json.Marshal(ref)
	var form map[string]any
	if err == nil {
		err = json.Unmarshal(raw, &form)
	}
	if err != nil {
		t.Fatal(err)
	}
	if required, ok := form["required"].([]any); ok {
		slices.SortFunc(required, func(a, b any) int { return strings.Compare(a.(string), b.(string)) })
	}
	return undocumented(form).(map[string]any)
}

// undocumented is the schema s without its descriptions, at every level.
func undocumented(s any) any {
	m, ok := s.(map[string]any)
	if !ok {
		return s
	}
	delete(m, "description")
	if props, ok := m["properties"].(map[string]any); ok {
		for name, p := range props {
			props[name] = undocumented(p)
		}
	}
	for _, key := range []string{"items", "additionalProperties", "not"} {
		if sub, ok := m[key]; ok {
			m[key] = undocumented(sub)
		}
	}
	for _, key := range []string{"allOf", "oneOf", "anyOf"} {
		if subs, ok := m[key].([]any); ok {
			for i := range subs {
				subs[i] = undocumented(subs[i])
			}
		}
	}
	return m
}

// webhookSampleID is the n-th of the samples' ids.
func webhookSampleID(n int) uuid.UUID {
	return uuid.MustParse(fmt.Sprintf("0193e4c2-7a00-7000-8000-%012d", n))
}

// webhookRenderedSamples are a resource of each kind as a delivery renders
// it, its read shape's JSON less the fields of webhookShapes, and as a
// reader reads it, its read shape's JSON.
func webhookRenderedSamples(t *testing.T) (rendered, read map[webhookdomain.Kind][]byte) {
	t.Helper()
	at, item, project, account := time.Date(2026, 3, 4, 5, 6, 7, 0, time.UTC), webhookSampleID(4), webhookSampleID(6), webhookSampleID(3)
	by, none := nullable.NewNullableWithValue(account), nullable.NewNullNullable[uuid.UUID]()
	noDate, noTime := nullable.NewNullNullable[shared.Date](), nullable.NewNullNullable[time.Time]()
	read = map[webhookdomain.Kind][]byte{}
	for kind, v := range map[webhookdomain.Kind]any{
		webhookdomain.KindIssue: issuegen.IssueDetail{ID: item, WorkspaceID: webhookSampleID(2), ProjectID: project, SequenceID: 12, Name: "Fix it",
			StateID: webhookSampleID(9), Priority: apigen.IssuePriorityHigh, Intake: nullable.NewNullNullable[issuegen.IssueIntake](),
			ParentID: nullable.NewNullableWithValue(webhookSampleID(8)), CycleID: none, StartDate: noDate, TargetDate: noDate, CompletedAt: noTime,
			ArchivedAt: noTime, AssigneeIds: []uuid.UUID{account}, LabelIds: []uuid.UUID{}, ModuleIds: []uuid.UUID{}, IsSubscribed: true,
			SubIssuesCount: 2, CreatedByID: by, UpdatedByID: by, CreatedAt: at, UpdatedAt: at},
		webhookdomain.KindIssueComment: issuegen.IssueComment{ID: item, IssueID: webhookSampleID(7), ActorID: account, CommentHTML: "<p>Done</p>",
			EditedAt: noTime, Reactions: []issuegen.CommentReaction{}, CreatedAt: at, UpdatedAt: at},
		webhookdomain.KindCycle: planninggen.Cycle{ID: item, WorkspaceID: webhookSampleID(2), ProjectID: project, Name: "Sprint 3",
			StartDate: noDate, EndDate: noDate, Status: planninggen.CycleStatusDraft, OwnedByID: by, ArchivedAt: noTime, CreatedByID: by,
			UpdatedByID: by, CreatedAt: at, UpdatedAt: at},
		webhookdomain.KindModule: planninggen.Module{ID: item, WorkspaceID: webhookSampleID(2), ProjectID: project, Name: "Billing",
			StartDate: noDate, TargetDate: noDate, Status: planninggen.ModuleStatusBacklog, LeadID: none, MemberIds: []uuid.UUID{account},
			ArchivedAt: noTime, CreatedByID: by, UpdatedByID: by, CreatedAt: at, UpdatedAt: at},
		webhookdomain.KindProject: projectgen.Project{ID: item, WorkspaceID: webhookSampleID(2), Name: "Web", Identifier: "WEB",
			Network: projectgen.ProjectNetworkN2, ProjectLeadID: by, DefaultAssigneeID: none, ArchivedAt: noTime, Timezone: "UTC",
			LogoProps:         apigen.LogoProps{InUse: new(apigen.LogoPropsInUseEmoji), Emoji: &apigen.LogoEmoji{Value: new("128640")}},
			CoverImageAssetID: nullable.NewNullableWithValue(webhookSampleID(10)), CoverBuiltinID: nullable.NewNullNullable[string](),
			MemberIds: []uuid.UUID{account}, MemberRole: nullable.NewNullableWithValue(projectgen.ProjectRoleN20),
			SortOrder: nullable.NewNullableWithValue(65535.0), CoverImageURL: nullable.NewNullableWithValue("https://files.example/c.png?X-Amz-Signature=0f"),
			CoverImageURLExpiresAt: nullable.NewNullableWithValue(at), CreatedAt: at, UpdatedAt: at},
	} {
		b, err := json.Marshal(v)
		if err != nil {
			t.Fatal(err)
		}
		read[kind] = b
	}
	rendered = map[webhookdomain.Kind][]byte{}
	for kind, b := range read {
		var fields map[string]any
		if err := json.Unmarshal(b, &fields); err != nil {
			t.Fatal(err)
		}
		for _, s := range webhookShapes {
			if webhookEnvelopes[kind].rendered == s.shape {
				for _, field := range s.less {
					delete(fields, field)
				}
			}
		}
		rendered[kind], _ = json.Marshal(fields) // decoded JSON: cannot fail
	}
	return rendered, read
}
