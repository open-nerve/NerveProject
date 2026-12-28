package sharedtest

import (
	"encoding/json"
	"net/netip"
	"reflect"
	"testing"
	"time"

	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// ChangesCoverEveryField fails t for each field of T that changes gives no
// change for, set alone to a value other than its zero (differing), unless
// excluded names it, by the reason given; for each field excluded names that
// changes compares; and for each name excluded has that is no field of T. A
// struct field of T's own package is its fields, each alone.
func ChangesCoverEveryField[T any](t *testing.T, changes func(before, after T) []shared.Change, excluded map[string]string) {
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

// EveryFieldCrosses fails t when a field of A is lost on the way to B and
// back, or one of B on the way to A: out and in are an adapter's own words for
// the same value, as the wire has it and as the domain does. Each is tried on
// a value whose every field is other than its zero (differing), so that a
// field added to a type and left out of a conversion, which compiles, fails.
func EveryFieldCrosses[A, B any](t *testing.T, out func(A) B, in func(B) A) {
	t.Helper()
	crosses(t, out, in)
	crosses(t, in, out)
}

func crosses[A, B any](t *testing.T, there func(A) B, back func(B) A) {
	t.Helper()
	var from A
	reflect.ValueOf(&from).Elem().Set(differing(t, reflect.TypeFor[A]()))
	if to := back(there(from)); !reflect.DeepEqual(from, to) {
		t.Errorf("%s became %s on the way through %s", asJSON(t, from), asJSON(t, to), reflect.TypeFor[B]())
	}
}

// asJSON is v for a message: the pointers in it by what they point to.
func asJSON(t *testing.T, v any) string {
	t.Helper()
	text, err := json.Marshal(v)
	if err != nil {
		t.Fatal(err)
	}
	return string(text)
}

// differing is a value of typ other than its zero: a value pointed to, a
// slice or a map of one element, the time a second after the Unix epoch and
// its date, the loopback address, a function that answers zero values, an
// array whose first element differs, a struct whose fields each differ, "x",
// true or 1.
func differing(t *testing.T, typ reflect.Type) reflect.Value {
	t.Helper()
	v := reflect.New(typ).Elem()
	switch kind := typ.Kind(); {
	case typ == reflect.TypeFor[time.Time]():
		v.Set(reflect.ValueOf(time.Unix(1, 0)))
	case typ == reflect.TypeFor[shared.Date]():
		v.Set(reflect.ValueOf(shared.DateOf(time.Unix(1, 0).UTC())))
	case typ == reflect.TypeFor[netip.Addr]():
		v.Set(reflect.ValueOf(netip.IPv6Loopback()))
	case kind == reflect.Func:
		v.Set(reflect.MakeFunc(typ, func([]reflect.Value) []reflect.Value {
			results := make([]reflect.Value, typ.NumOut())
			for i := range results {
				results[i] = reflect.Zero(typ.Out(i))
			}
			return results
		}))
	case kind == reflect.Pointer:
		v.Set(reflect.New(typ.Elem()))
		v.Elem().Set(differing(t, typ.Elem()))
	case kind == reflect.Slice:
		v.Set(reflect.Append(v, differing(t, typ.Elem())))
	case kind == reflect.Map:
		v.Set(reflect.MakeMap(typ))
		v.SetMapIndex(differing(t, typ.Key()), differing(t, typ.Elem()))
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
