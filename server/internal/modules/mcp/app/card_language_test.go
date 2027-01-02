package app

import (
	"encoding/json"
	"reflect"
	"strings"
	"testing"
	"unicode"

	"github.com/open-nerve/NerveProject/server/internal/modules/mcp/domain"
)

func hasCardHan(s string) bool {
	return strings.IndexFunc(s, func(r rune) bool { return unicode.Is(unicode.Han, r) || strings.ContainsRune("，。；、", r) }) >= 0
}

// Ignore only human-facing descriptions and the contents of synthetic
// examples when comparing the two machine contracts.
func contractWithoutCopy(x any) {
	switch v := x.(type) {
	case object:
		for k, child := range v {
			if _, text := child.(string); text && k == "description" {
				delete(v, k)
				continue
			}
			if _, samples := child.([]object); samples && k == "examples" {
				delete(v, k)
				continue
			}
			contractWithoutCopy(child)
		}
	case []object:
		for _, child := range v {
			contractWithoutCopy(child)
		}
	case []any:
		for _, child := range v {
			contractWithoutCopy(child)
		}
	}
}
func TestCardLanguagesPreserveContract(t *testing.T) {
	live := domain.Released()
	for _, profile := range []string{"full", "daily", "limited"} {
		q := adminCardQuery(t)
		keys := live.Choices()
		if profile == "limited" {
			for _, right := range []string{"D.add", "W.delete", "J.delete", "W.priority", "R.project", "R.assign", "W.children", "X.description_replace", "C.key"} {
				delete(keys, right)
			}
		}
		q.Catalog = live.Project(keys, profile == "daily")
		q.WorkspaceKeys = keys
		q.Language = "zh-CN"
		zh := adminCards(t, q)
		q.Language = "en"
		en := adminCards(t, q)
		for name, translated := range en {
			original := zh[name]
			raw, err := json.Marshal(translated)
			if err != nil {
				t.Fatal(err)
			}
			if hasCardHan(string(raw)) || !hasCardHan(original["title"].(string)) || translated["title"] == "" || translated["description"] == "" {
				t.Fatalf("%s %s untranslated text: %s", profile, name, translated["description"])
			}
			schema := translated["inputSchema"].(object)
			samples := schema["examples"].([]object)
			if len(samples) != len(original["inputSchema"].(object)["examples"].([]object)) {
				t.Fatal("lost example", name)
			}
			for _, args := range samples {
				if err := validateCardSchema(t, schema, args); err != nil {
					t.Errorf("%s: %v", name, err)
				}
			}
			for _, card := range []object{translated, original} {
				delete(card, "title")
				contractWithoutCopy(card)
			}
			if !reflect.DeepEqual(original, translated) {
				t.Errorf("%s changed its contract", name)
			}
		}
	}
}
