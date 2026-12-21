package domain

import "testing"

// BenchmarkNewPasswordRules measures what the common-password list costs in memory once loaded (M2 handoff §2, M8 P7c
// spec §2.11 ②): go test -run '^$' -bench NewPasswordRules -benchmem ./internal/modules/identity/domain/. The list's
// 278,161 bytes are embedded (commonPasswordsFile: the program's read-only data, not the heap); NewPasswordRules
// splits it into strings that point into those bytes, so its B/op is the slice of string headers (16 bytes an entry on
// 64-bit, a large object rounded up to whole pages) and the struct, allocated once a process (the identity module
// builds one PasswordRules as it starts).
func BenchmarkNewPasswordRules(b *testing.B) {
	b.ReportAllocs()
	for b.Loop() {
		if r := NewPasswordRules(); len(r.common) == 0 {
			b.Fatal("the common-password list parsed to no entry")
		}
	}
}
