package domain_test

import (
	"reflect"
	"testing"
	"time"

	"github.com/open-nerve/NerveProject/server/internal/modules/project/domain"
	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// Each field of a project is a field ProjectChanges compares or one named here with why it is no field of a change
// (M8 P2a spec 2.2, 2.6, R5), so that a field added to Project is neither compared nor excluded, and fails this, until
// its change is decided: else a PATCH of it alone would write it, yet publish nothing.
func TestProjectChangesCoverEveryField(t *testing.T) {
	coversEvery(t, domain.ProjectChanges, map[string]string{
		"ID":          "the project itself, the event's entity",
		"WorkspaceID": "its workspace, the event's, which no write changes",
		"CoverImage":  "the uploaded cover's signed address, read for the caller, not stored",
		"ArchivedAt":  "its archive and unarchive, which publish events of their own",
		"CreatedAt":   "stamped once, by its creation",
		"UpdatedAt":   "stamped by each write, a change of nothing too",
		"MemberRole":  "the caller's view: his role in it",
		"SortOrder":   "the caller's view: its place in his sidebar",
		"MemberIDs":   "its members, which the member writes change",
	})
}

// coversEvery fails t for each field of T that changes gives no change for, set alone to a value other than its zero
// (differing), unless excluded names it, by the reason given; for each field excluded names that changes compares; and
// for each name excluded has that is no field of T. A struct field of T's own package is its fields, each alone.
func coversEvery[T any](t *testing.T, changes func(before, after T) []shared.Change, excluded map[string]string) {
	t.Helper()
	typ := reflect.TypeFor[T]()
	for i := range typ.NumField() {
		paths := [][]int{{i}}
		if f := typ.Field(i).Type; f.Kind() == reflect.Struct && f.PkgPath() == typ.PkgPath() {
			paths = nil
			for j := range f.NumField() {
				paths = append(paths, []int{i, j})
			}
		}
		for _, path := range paths {
			var before, after T
			name, field := typ.Field(i).Name, typ.FieldByIndex(path)
			if len(path) > 1 {
				name += "." + field.Name
			}
			reflect.ValueOf(&after).Elem().FieldByIndex(path).Set(differing(t, field.Type))
			why, out := excluded[name]
			delete(excluded, name)
			switch compared := len(changes(before, after)) > 0; {
			case !compared && !out:
				t.Errorf("%s.%s is neither compared nor excluded", typ.Name(), name)
			case compared && out:
				t.Errorf("%s.%s is compared, yet excluded as %q", typ.Name(), name, why)
			}
		}
	}
	for name := range excluded {
		t.Errorf("%s has no field %s to exclude", typ.Name(), name)
	}
}

// differing is a value of typ other than its zero: a new zero value pointed to, a slice of one zero element, the time
// a second after the Unix epoch, an array whose first element differs, a struct whose fields each differ, "x", true or 1.
func differing(t *testing.T, typ reflect.Type) reflect.Value {
	t.Helper()
	v := reflect.New(typ).Elem()
	switch kind := typ.Kind(); {
	case typ == reflect.TypeFor[time.Time]():
		v.Set(reflect.ValueOf(time.Unix(1, 0)))
	case kind == reflect.Pointer:
		v.Set(reflect.New(typ.Elem()))
	case kind == reflect.Slice:
		v.Set(reflect.MakeSlice(typ, 1, 1))
	case kind == reflect.Array:
		v.Index(0).Set(differing(t, typ.Elem()))
	case kind == reflect.Struct:
		for i := range typ.NumField() {
			if !typ.Field(i).IsExported() {
				t.Fatalf("no value of %s to differ by: its field %s is unexported", typ, typ.Field(i).Name)
			}
			v.Field(i).Set(differing(t, typ.Field(i).Type))
		}
	case kind == reflect.String:
		v.SetString("x")
	case kind == reflect.Bool:
		v.SetBool(true)
	case v.CanInt():
		v.SetInt(1)
	case v.CanUint():
		v.SetUint(1)
	case v.CanFloat():
		v.SetFloat(1)
	default:
		t.Fatalf("no value of %s to differ by", typ)
	}
	return v
}
