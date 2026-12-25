package domain

import (
	"errors"
	"reflect"
	"slices"
	"testing"

	"github.com/open-nerve/NerveProject/server/internal/shared"
)

func ptr[T any](v T) *T { return &v }

// fieldCodes are the fields of err and their codes, "field:code", when it
// is one 422 validation_failed; nil, and the test fails, when it is not.
func fieldCodes(t *testing.T, err error) []string {
	t.Helper()
	var se *shared.Error
	if !errors.As(err, &se) || se.ProblemStatus() != 422 || se.Code != shared.CodeValidationFailed {
		t.Errorf("error = %v, want one 422 validation_failed", err)
		return nil
	}
	var got []string
	for _, f := range se.Fields {
		got = append(got, f.Field+":"+f.Code)
	}
	return got
}

// The tabs split the senders (spec 2.3, R3): all is every sender but
// mentioned, mentions is mentioned alone; each of the four is in exactly
// one; another tab has none.
func TestTabSenders(t *testing.T) {
	if got := TabSenders(TabAll); !slices.Equal(got, []Sender{SenderCreated, SenderAssigned, SenderSubscribed}) {
		t.Errorf("TabSenders(all) = %v", got)
	}
	if got := TabSenders(TabMentions); !slices.Equal(got, []Sender{SenderMentioned}) {
		t.Errorf("TabSenders(mentions) = %v", got)
	}
	for _, tab := range []Tab{"", "mention", "All"} {
		if got := TabSenders(tab); got != nil {
			t.Errorf("TabSenders(%q) = %v, want none", tab, got)
		}
	}
	for _, s := range []Sender{SenderCreated, SenderAssigned, SenderSubscribed, SenderMentioned} {
		if in := slices.Contains(TabSenders(TabAll), s); in == slices.Contains(TabSenders(TabMentions), s) {
			t.Errorf("%s is in all: %v, and in mentions too or in neither", s, in)
		}
	}
}

// The filter of the list's query (spec 2.3) and of mark-all-read's body
// (spec 2.7), each value optional. tab is all by default, archived and
// snoozed false. type, only in the all tab, is a set of assigned, created
// and subscribed, each once and not none, and names exactly the senders
// selected, in the canonical order. snoozed=false is taken with
// archived=true, the archived view's query (M8 P5 spec §2.7).
//
// A bad value is a 422: invalid_format for a tab that is not one, and for a
// type with an empty, an unknown or a repeated member (mentioned is no
// type); not_allowed for any type in the mentions tab, and for snoozed with
// archived, which selects the snoozed among the archived (M8 P5 spec §2.7,
// R5). Every bad value is in the one 422, in the order tab, type, snoozed.
func TestNewFilter(t *testing.T) {
	all := []Sender{SenderCreated, SenderAssigned, SenderSubscribed}
	mentions := Tab("mentions")
	tests := []struct {
		name   string
		values FilterValues
		want   Filter
	}{
		{"nothing", FilterValues{}, Filter{Senders: all}},
		{"tab all", FilterValues{Tab: ptr(TabAll)}, Filter{Senders: all}},
		{"tab mentions", FilterValues{Tab: &mentions}, Filter{Senders: []Sender{SenderMentioned}}},
		{"one type", FilterValues{Type: &[]Sender{SenderSubscribed}}, Filter{Senders: []Sender{SenderSubscribed}}},
		{"two types in canonical order", FilterValues{Tab: ptr(TabAll), Type: &[]Sender{SenderSubscribed, SenderAssigned}},
			Filter{Senders: []Sender{SenderAssigned, SenderSubscribed}}},
		{"every type", FilterValues{Type: &[]Sender{SenderSubscribed, SenderAssigned, SenderCreated}}, Filter{Senders: all}},
		{"archived", FilterValues{Archived: ptr(true)}, Filter{Senders: all, Archived: true}},
		{"archived, not snoozed", FilterValues{Archived: ptr(true), Snoozed: ptr(false)}, Filter{Senders: all, Archived: true}},
		{"snoozed", FilterValues{Snoozed: ptr(true)}, Filter{Senders: all, Snoozed: true}},
		{"snoozed, not archived", FilterValues{Archived: ptr(false), Snoozed: ptr(true)}, Filter{Senders: all, Snoozed: true}},
		{"neither", FilterValues{Archived: ptr(false), Snoozed: ptr(false)}, Filter{Senders: all}},
		{"a type, archived", FilterValues{Tab: ptr(TabAll), Type: &[]Sender{SenderSubscribed}, Archived: ptr(true), Snoozed: ptr(false)},
			Filter{Senders: []Sender{SenderSubscribed}, Archived: true}},
		{"mentions, snoozed", FilterValues{Tab: &mentions, Archived: ptr(false), Snoozed: ptr(true)}, Filter{Senders: []Sender{SenderMentioned}, Snoozed: true}},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got, err := NewFilter(tt.values)
			if err != nil || !reflect.DeepEqual(got, tt.want) {
				t.Errorf("NewFilter() = %+v, %v; want %+v", got, err, tt.want)
			}
		})
	}
	refused := []struct {
		name   string
		values FilterValues
		want   []string
	}{
		{"empty tab", FilterValues{Tab: ptr(Tab(""))}, []string{"tab:invalid_format"}},
		{"unknown tab", FilterValues{Tab: ptr(Tab("mention"))}, []string{"tab:invalid_format"}},
		{"tab in another case", FilterValues{Tab: ptr(Tab("All"))}, []string{"tab:invalid_format"}},
		{"type with mentions", FilterValues{Tab: &mentions, Type: &[]Sender{SenderAssigned}}, []string{"type:not_allowed"}},
		{"empty type with mentions", FilterValues{Tab: &mentions, Type: &[]Sender{}}, []string{"type:not_allowed"}},
		{"bad type with mentions", FilterValues{Tab: &mentions, Type: &[]Sender{SenderAssigned, SenderAssigned}}, []string{"type:not_allowed"}},
		{"empty type", FilterValues{Type: &[]Sender{}}, []string{"type:invalid_format"}},
		{"empty member", FilterValues{Type: &[]Sender{""}}, []string{"type:invalid_format"}},
		{"empty member among others", FilterValues{Type: &[]Sender{SenderAssigned, "", SenderCreated}}, []string{"type:invalid_format"}},
		{"repeated member", FilterValues{Type: &[]Sender{SenderAssigned, SenderCreated, SenderAssigned}}, []string{"type:invalid_format"}},
		{"mentioned is no type", FilterValues{Type: &[]Sender{SenderMentioned}}, []string{"type:invalid_format"}},
		{"unknown sender", FilterValues{Type: &[]Sender{"watching"}}, []string{"type:invalid_format"}},
		{"type in another case", FilterValues{Type: &[]Sender{"Assigned"}}, []string{"type:invalid_format"}},
		{"blank in type", FilterValues{Type: &[]Sender{SenderAssigned, " created"}}, []string{"type:invalid_format"}},
		{"type under a bad tab", FilterValues{Tab: ptr(Tab("x")), Type: &[]Sender{SenderAssigned}}, []string{"tab:invalid_format"}},
		{"both", FilterValues{Tab: ptr(Tab("x")), Type: &[]Sender{SenderMentioned}}, []string{"tab:invalid_format", "type:invalid_format"}},
		{"archived and snoozed", FilterValues{Archived: ptr(true), Snoozed: ptr(true)}, []string{"snoozed:not_allowed"}},
		{"a bad tab, archived and snoozed", FilterValues{Tab: ptr(Tab("x")), Archived: ptr(true), Snoozed: ptr(true)},
			[]string{"tab:invalid_format", "snoozed:not_allowed"}},
		{"a type with mentions, archived and snoozed", FilterValues{Tab: &mentions, Type: &[]Sender{"x"}, Archived: ptr(true), Snoozed: ptr(true)},
			[]string{"type:not_allowed", "snoozed:not_allowed"}},
		{"all at once", FilterValues{Tab: ptr(Tab("x")), Type: &[]Sender{"", ""}, Archived: ptr(true), Snoozed: ptr(true)},
			[]string{"tab:invalid_format", "type:invalid_format", "snoozed:not_allowed"}},
	}
	for _, tt := range refused {
		t.Run(tt.name, func(t *testing.T) {
			got, err := NewFilter(tt.values)
			if fields := fieldCodes(t, err); !slices.Equal(fields, tt.want) || !reflect.DeepEqual(got, Filter{}) {
				t.Errorf("NewFilter() = %+v with %v, want nothing with %v", got, fields, tt.want)
			}
		})
	}
}

// The list's filter is NewFilter's with its read (spec 2.3): absent, it
// lists read and unread alike. A refused filter is nothing, whatever its
// read.
func TestNewListFilter(t *testing.T) {
	values := FilterValues{Tab: ptr(TabAll), Type: &[]Sender{SenderSubscribed}, Archived: ptr(true)}
	want := Filter{Senders: []Sender{SenderSubscribed}, Archived: true}
	for _, read := range []*bool{nil, ptr(true), ptr(false)} {
		if got, err := NewListFilter(ListValues{FilterValues: values, Read: read}); err != nil || !reflect.DeepEqual(got, ListFilter{Filter: want, Read: read}) {
			t.Errorf("NewListFilter() = %+v, %v; want %+v with its read", got, err, want)
		}
	}
	got, err := NewListFilter(ListValues{FilterValues: FilterValues{Tab: ptr(Tab("x"))}, Read: ptr(true)})
	if fields := fieldCodes(t, err); !slices.Equal(fields, []string{"tab:invalid_format"}) || !reflect.DeepEqual(got, ListFilter{}) {
		t.Errorf("NewListFilter() of a bad tab = %+v with %v, want nothing with the tab's problem", got, fields)
	}
}
