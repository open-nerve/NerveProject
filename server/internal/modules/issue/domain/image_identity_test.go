package domain

import (
	"reflect"
	"slices"
	"testing"
	"uuid"
)

func TestImageContentIdentity(t *testing.T) {
	const a = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
	const b = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"
	sources := []string{b, "", a, "AAAAAAAA-AAAA-4AAA-8AAA-AAAAAAAAAAAA", "aaaaaaaaaaaa4aaa8aaaaaaaaaaaaaaa",
		"urn:uuid:" + a, "{" + a + "}", " " + a, a + " ", "/" + a, "https://example.test/" + a,
		a + "?x=1", "<image-component>", "invalid", "00000000-0000-0000-0000-000000000000", b}
	var images []ContentImage
	for _, source := range sources {
		images = append(images, ContentImage{Source: source, MayNameAsset: true}, ContentImage{Source: source})
	}
	before := slices.Clone(images)
	want := []uuid.UUID{uuid.MustParse(b), uuid.MustParse(a), uuid.Nil(), uuid.MustParse(b)}
	got := (ContentIdentity{Images: images}).AssetImageIDs()
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("internal references=%v want %v", got, want)
	}
	if !reflect.DeepEqual(images, before) {
		t.Fatal("extracting references mutated content identity")
	}
	if got := (ContentIdentity{}).AssetImageIDs(); len(got) != 0 {
		t.Fatalf("empty identity has references: %v", got)
	}
}

func TestImageIdentitySkipActivity(t *testing.T) {
	component := func(source string) ContentImage { return ContentImage{Source: source, MayNameAsset: true} }
	a, b, c, none := component("a"), component("b"), component("c"), component("")
	before := RichText{HTML: "old", Identity: ContentIdentity{Images: []ContentImage{b, a, b}}}
	for _, tc := range []struct {
		name    string
		images  []ContentImage
		changed bool
	}{
		{"same", []ContentImage{b, a, b}, false},
		{"order", []ContentImage{a, b, b}, true},
		{"duplicate removed", []ContentImage{b, a}, true},
		{"source changed", []ContentImage{b, c, b}, true},
		{"empty source added", []ContentImage{b, none, a, b}, true},
		{"no longer names an asset", []ContentImage{b, {Source: "a"}, b}, true},
		{"all removed", nil, true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			next := RichText{HTML: "next", Identity: ContentIdentity{Images: tc.images}}
			got := CompareDescription(before, next, true)
			if !got.Write || got.Changed != tc.changed || !reflect.DeepEqual(got.Content, next) {
				t.Fatalf("description change=%+v want changed=%v", got, tc.changed)
			}
		})
	}
	if !(ContentIdentity{}).Equal(ContentIdentity{Images: []ContentImage{}}) {
		t.Fatal("empty image slice changed identity")
	}
}
