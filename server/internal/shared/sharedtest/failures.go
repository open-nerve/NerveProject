package sharedtest

import (
	"context"
	"errors"
	"reflect"
	"strings"
	"testing"

	"github.com/open-nerve/NerveProject/server/internal/shared"
)

// Store is a store whose failures are to be checked
// (StoreFailuresAreErrors).
type Store struct {
	Store any
	// Given are the arguments, after the context, of a method that refuses
	// made-up ones.
	Given map[string][]any
	// Left are the methods left out, each with why.
	Left map[string]string
}

// StoreFailuresAreErrors calls each method of s that takes a context and may
// fail, on ctx, cancelled, and fails t unless it answers the context's error
// and nothing else. A failure must never read as an answer: "not there" or
// "none", which a use case would go on with, or an error of nerve's own,
// which it or the API would take for a refusal.
//
// It finds the methods itself, so that one added is called too, with values
// other than zero ones, so that each has something to ask the database. ctx
// carries a transaction for a store with methods that ask for one.
func StoreFailuresAreErrors(t *testing.T, ctx context.Context, s Store) {
	t.Helper()
	ctx, cancel := context.WithCancel(ctx)
	cancel()
	v, called := reflect.ValueOf(s.Store), 0
	for i := range v.NumMethod() {
		name, typ := v.Type().Method(i).Name, v.Method(i).Type()
		if typ.NumIn() == 0 || typ.In(0) != reflect.TypeFor[context.Context]() || typ.NumOut() == 0 || typ.Out(typ.NumOut()-1) != reflect.TypeFor[error]() {
			continue
		}
		given := s.Given[name]
		delete(s.Given, name)
		if s.Left[name] != "" {
			delete(s.Left, name)
			continue
		}
		called++
		t.Run(name, func(t *testing.T) {
			args := []reflect.Value{reflect.ValueOf(ctx)}
			for n := 1; n < typ.NumIn(); n++ {
				if given != nil {
					args = append(args, reflect.ValueOf(given[n-1]))
				} else {
					args = append(args, differing(t, typ.In(n)))
				}
			}
			results := v.Method(i).Call(args)
			err, _ := results[len(results)-1].Interface().(error)
			if !errors.Is(err, context.Canceled) {
				t.Errorf("the error is %v, want the context's", err)
			} else if own := ownError(err); own != nil {
				t.Errorf("the error is %v, which is %T too, want the context's alone", err, own)
			}
			for _, r := range results[:len(results)-1] {
				if !r.IsZero() {
					t.Errorf("it answers %+v beside its error, want nothing", r.Interface())
				}
			}
		})
	}
	if called == 0 {
		t.Errorf("%T has no method that takes a context and may fail", s.Store)
	}
	for name := range s.Given {
		t.Errorf("%T has no method %s that takes a context and may fail", s.Store, name)
	}
	for name := range s.Left {
		t.Errorf("%T has no method %s to leave out", s.Store, name)
	}
}

// ownError is the first error in err's tree that nerve gives a meaning: one
// of a type of nerve's, or a sentinel other than the context's.
func ownError(err error) error {
	sentinel, own := reflect.TypeOf(errors.New("")), reflect.TypeFor[shared.Error]().PkgPath()
	typ := reflect.TypeOf(err)
	if typ == sentinel && !errors.Is(err, context.Canceled) {
		return err
	}
	if typ.Kind() == reflect.Pointer {
		typ = typ.Elem()
	}
	if strings.HasPrefix(typ.PkgPath(), strings.TrimSuffix(own, "shared")) {
		return err
	}
	var under []error
	switch e := any(err).(type) {
	case interface{ Unwrap() error }:
		under = []error{e.Unwrap()}
	case interface{ Unwrap() []error }:
		under = e.Unwrap()
	}
	for _, e := range under {
		if e == nil {
			continue
		}
		if found := ownError(e); found != nil {
			return found
		}
	}
	return nil
}
