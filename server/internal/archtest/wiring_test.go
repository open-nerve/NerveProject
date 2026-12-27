package archtest

import (
	"go/types"
	"slices"
	"testing"
)

// testReads are the module functions that no production code calls: they
// name what bootstrap's tests hold the module to.
var testReads = []string{"Actions", "ExternalTypes", "ReservedSlugs", "RuleKeys"}

// TestBootstrapTakesWhatEachModuleOffers holds the composition to every
// module: each function a module's root package exports, each method of its
// Module and each port of its Provided is used outside the module. So a new
// module's subscribers, event types, jobs with the kinds it enqueues, purger,
// logs and routes are not left behind: nothing else says that they are,
// neither when it starts nor when its first job waits for a worker.
func TestBootstrapTakesWhatEachModuleOffers(t *testing.T) {
	pkgs := typedPackages(t)
	used := map[string]bool{}
	for _, p := range pkgs {
		for _, o := range p.TypesInfo.Uses {
			if f, ok := o.(*types.Func); ok && f.Pkg() != nil && f.Pkg().Path() != p.PkgPath {
				used[f.FullName()] = true
			}
		}
		for _, s := range p.TypesInfo.Selections {
			if s.Obj().Pkg() != nil && s.Obj().Pkg().Path() != p.PkgPath {
				used[types.TypeString(s.Recv(), nil)+"."+s.Obj().Name()] = true
			}
		}
	}
	offers := 0
	check := func(name, what string) {
		offers++
		if !used[name] {
			t.Errorf("%s is used nowhere outside its module: wire it, or take it away", what)
		}
	}
	for _, p := range pkgs {
		module, layer, ok := moduleOf(p.PkgPath)
		if !ok || layer != "" {
			continue
		}
		for _, name := range p.Types.Scope().Names() {
			o := p.Types.Scope().Lookup(name)
			if f, ok := o.(*types.Func); ok && f.Exported() && !slices.Contains(testReads, name) {
				check(f.FullName(), module+"."+name)
			}
		}
		if m, ok := p.Types.Scope().Lookup("Module").(*types.TypeName); ok {
			for f := range m.Type().(*types.Named).Methods() {
				if f.Exported() {
					check(f.FullName(), module+".Module."+f.Name())
				}
			}
		}
		if provided, ok := p.Types.Scope().Lookup("Provided").(*types.TypeName); ok {
			for f := range provided.Type().Underlying().(*types.Struct).Fields() {
				if f.Exported() {
					check(provided.Type().String()+"."+f.Name(), module+".Provided."+f.Name())
				}
			}
		}
	}
	// A loader that finds no module must not pass as "all is wired".
	if offers < 50 {
		t.Errorf("met %d offers of the modules: the rule checks nothing", offers)
	}
}
