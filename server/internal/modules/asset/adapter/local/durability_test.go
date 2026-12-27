package local

import (
	"bytes"
	"errors"
	"io/fs"
	"os"
	"path/filepath"
	"strings"
	"syscall"
	"testing"

	"github.com/open-nerve/NerveProject/server/internal/modules/asset/domain"
)

// powerCut is what a power cut leaves for certain: of each file the bytes, and
// of each directory the entries, that it had when it was last synced. A file
// is known by its identity, as a rename changes its name.
type powerCut struct {
	t    *testing.T
	left []syncedFile
}

type syncedFile struct {
	fs.FileInfo
	bytes   []byte
	entries map[string]fs.FileInfo
}

func (p *powerCut) sync(file *os.File) error {
	info, err := file.Stat()
	if err != nil {
		p.t.Fatal(err)
	}
	synced := syncedFile{FileInfo: info}
	if !info.IsDir() {
		synced.bytes, err = os.ReadFile(file.Name())
	} else if entries, readErr := os.ReadDir(file.Name()); readErr != nil {
		err = readErr
	} else {
		synced.entries = make(map[string]fs.FileInfo, len(entries))
		for _, entry := range entries {
			if synced.entries[entry.Name()], err = entry.Info(); err != nil {
				break
			}
		}
	}
	if err != nil {
		p.t.Fatal(err)
	}
	p.left = append(p.left, synced)
	return nil
}

func (p *powerCut) lastSync(info fs.FileInfo) (syncedFile, bool) {
	for i := len(p.left) - 1; i >= 0; i-- {
		if os.SameFile(p.left[i].FileInfo, info) {
			return p.left[i], true
		}
	}
	return syncedFile{}, false
}

// find is what is left at path below from, a directory that was there before
// the test, and whether anything is.
func (p *powerCut) find(from, path string) (syncedFile, bool) {
	info, err := os.Stat(from)
	if err != nil {
		p.t.Fatal(err)
	}
	at, ok := p.lastSync(info)
	for name := range strings.SplitSeq(path, "/") {
		if !ok || at.entries[name] == nil {
			return syncedFile{}, false
		}
		at, ok = p.lastSync(at.entries[name])
	}
	return at, ok
}

func durableStore(t *testing.T, root string, sync func(*os.File) error) *Store {
	t.Helper()
	deps := newStorageTestStore(t, t.TempDir()).deps
	s, err := newStore(Config{Root: root, SizeLimit: 5242880}, deps, sync)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = s.Close() })
	return s
}

// An upload and a sealed copy survive a power cut from the moment they are
// answered, down from the first directory nerve made for them; and what is
// deleted does not come back.
func TestLocalObjectsSurviveAPowerCut(t *testing.T) {
	before := t.TempDir()
	disk := &powerCut{t: t}
	s := durableStore(t, filepath.Join(before, "nerve", "files"), disk.sync)

	grant := uploadGrant(t, s, 6)
	if err := s.Put(t.Context(), grant, strings.NewReader("upload")); err != nil {
		t.Fatal(err)
	}
	source, err := s.Inspect(t.Context(), grant.Key)
	if err != nil {
		t.Fatal(err)
	}
	survives := func(key domain.ObjectKey) {
		t.Helper()
		object := "nerve/files/objects/" + string(key)
		data, _ := disk.find(before, object+"/data")
		meta, _ := disk.find(before, object+"/meta.json")
		if string(data.bytes) != "upload" || !bytes.Contains(meta.bytes, []byte(key)) {
			t.Errorf("a power cut leaves of %s the bytes %q and the metadata %q, want all of both", key, data.bytes, meta.bytes)
		}
		// The rename has two directories: the object must not stay in the one
		// it came from as well, whose clean-up would then take its files.
		if tmp, ok := disk.find(before, "nerve/files/tmp"); !ok || len(tmp.entries) != 0 {
			t.Errorf("a power cut leaves in tmp %v (known: %v), want it known to be empty", tmp.entries, ok)
		}
	}
	survives(grant.Key)

	sealed := candidateKey(t)
	if _, err := s.Seal(t.Context(), grant.Key, sealed, source.ETag); err != nil {
		t.Fatal(err)
	}
	survives(sealed)

	if err := s.Delete(t.Context(), grant.Key); err != nil {
		t.Fatal(err)
	}
	if objects, ok := disk.find(before, "nerve/files/objects"); !ok || len(objects.entries) != 1 || objects.entries[string(sealed)] == nil {
		t.Errorf("a power cut after the deletion leaves the objects %v, want the sealed copy alone", objects.entries)
	}
}

// A rename may be on the disk at any moment after it is made, before any sync
// has asked for it: what it brings into objects must be whole there already, or
// a power cut leaves an object without its files.
func TestLocalObjectsAreWholeFromTheirRename(t *testing.T) {
	root := t.TempDir()
	disk := &powerCut{t: t}
	looked := 0
	s := durableStore(t, root, func(file *os.File) error {
		objects, err := os.ReadDir(filepath.Join(root, "objects"))
		if err != nil && !errors.Is(err, fs.ErrNotExist) {
			t.Fatal(err)
		}
		for _, object := range objects {
			info, err := object.Info()
			if err != nil {
				t.Fatal(err)
			}
			looked++
			directory, _ := disk.lastSync(info)
			for _, name := range []string{"data", "meta.json"} {
				if entry := directory.entries[name]; entry == nil {
					t.Errorf("%s is among the objects before the disk has its %s", object.Name(), name)
				} else if _, ok := disk.lastSync(entry); !ok {
					t.Errorf("%s is among the objects before the disk has the bytes of its %s", object.Name(), name)
				}
			}
		}
		return disk.sync(file)
	})
	if err := s.Put(t.Context(), uploadGrant(t, s, 6), strings.NewReader("upload")); err != nil {
		t.Fatal(err)
	}
	if looked == 0 {
		t.Fatal("no sync came after the rename")
	}
}

// A deletion answered is on the disk, also when it finds the object gone: one
// before it may have failed at its sync, or its process been killed before it.
func TestLocalDeletionDoneAgainSurvivesAPowerCut(t *testing.T) {
	for name, before := range map[string]func(t *testing.T, s *Store, key domain.ObjectKey, refuse *bool){
		"its sync failed": func(t *testing.T, s *Store, key domain.ObjectKey, refuse *bool) {
			*refuse = true
			if err := s.Delete(t.Context(), key); !errors.Is(err, syscall.EIO) {
				t.Fatalf("Delete with its sync refused = %v", err)
			}
			*refuse = false
		},
		"its process was killed": func(t *testing.T, s *Store, key domain.ObjectKey, _ *bool) {
			if err := os.RemoveAll(filepath.Join(s.cfg.Root, "objects", string(key))); err != nil {
				t.Fatal(err)
			}
		},
	} {
		t.Run(name, func(t *testing.T) {
			root, disk, refuse := t.TempDir(), &powerCut{t: t}, false
			s := durableStore(t, root, func(file *os.File) error {
				if refuse {
					return syscall.EIO
				}
				return disk.sync(file)
			})
			grant := uploadGrant(t, s, 6)
			if err := s.Put(t.Context(), grant, strings.NewReader("upload")); err != nil {
				t.Fatal(err)
			}
			before(t, s, grant.Key, &refuse)
			if err := s.Delete(t.Context(), grant.Key); err != nil {
				t.Fatal(err)
			}
			if objects, ok := disk.find(root, "objects"); !ok || len(objects.entries) != 0 {
				t.Errorf("a power cut after the deletion leaves the objects %v, want none", objects.entries)
			}
		})
	}
}

// Whichever sync the disk refuses, nothing is confirmed.
func TestLocalUploadFailsWithAnyOfItsSyncs(t *testing.T) {
	for failing := 1; ; failing++ {
		syncs, armed := 0, false
		s := durableStore(t, t.TempDir(), func(*os.File) error {
			if armed {
				if syncs++; syncs == failing {
					return &fs.PathError{Op: "sync", Path: "/secret/path", Err: syscall.EIO}
				}
			}
			return nil
		})
		armed = true
		err := s.Put(t.Context(), uploadGrant(t, s, 6), strings.NewReader("upload"))
		if syncs < failing {
			if err != nil || failing != 6 {
				t.Errorf("an upload syncs %d times (error %v), want 5: the bytes, the metadata, their directory and the two of the rename", failing-1, err)
			}
			return
		}
		if !errors.Is(err, syscall.EIO) || strings.Contains(err.Error(), "secret") {
			t.Errorf("Put with its sync %d refused = %v, want that error without its path", failing, err)
		}
	}
}

// A file system that cannot sync a directory, as some network mounts, still
// takes files, and the store says so. One that fails to is another thing.
func TestLocalStoreOnAFileSystemWithoutDirectorySync(t *testing.T) {
	for _, tt := range []struct {
		errno syscall.Errno
		goes  bool
	}{{0, true}, {syscall.EINVAL, true}, {syscall.ENOTSUP, true}, {syscall.EIO, false}} {
		sync := func(file *os.File) error {
			if info, err := file.Stat(); err != nil || !info.IsDir() || tt.errno == 0 {
				return err
			}
			return tt.errno
		}
		s, err := newStore(Config{Root: t.TempDir(), SizeLimit: 5242880}, newStorageTestStore(t, t.TempDir()).deps, sync)
		if (err == nil) != tt.goes {
			t.Errorf("a directory's sync answers %v: newStore() = %v, want it to start: %v", tt.errno, err, tt.goes)
		}
		if err != nil {
			continue
		}
		if s.SyncsDirectories() != (tt.errno == 0) {
			t.Errorf("a directory's sync answers %v: SyncsDirectories() = %v", tt.errno, s.SyncsDirectories())
		}
		if err := s.Put(t.Context(), uploadGrant(t, s, 6), strings.NewReader("upload")); err != nil {
			t.Errorf("a directory's sync answers %v: Put() = %v, want it to go through", tt.errno, err)
		}
		if err := s.Close(); err != nil {
			t.Error(err)
		}
	}
}
