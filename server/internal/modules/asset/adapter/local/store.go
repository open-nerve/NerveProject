// Package local implements local file storage and its signed transfer grants.
package local

import (
	"context"
	"errors"
	"io/fs"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"sync"
	"sync/atomic"
	"syscall"
	"time"

	"github.com/open-nerve/NerveProject/server/internal/modules/asset/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/asset/domain"
)

type Config struct {
	Root      string
	SizeLimit int64
}

type Deps struct {
	UploadMAC, ReadMAC app.MAC
	RuntimeNow         func() time.Time
}

type Store struct {
	cfg       Config
	deps      Deps
	sync      func(*os.File) error
	root      *os.Root
	life      context.Context
	cancel    context.CancelFunc
	closed    atomic.Bool
	closeOnce sync.Once
	closeErr  error
	// noDirectorySync: the root's file system has said that it cannot.
	noDirectorySync atomic.Bool
}

func New(cfg Config, deps Deps) (*Store, error) {
	return newStore(cfg, deps, (*os.File).Sync)
}

// newStore is New with what syncs a file or a directory to the disk.
func newStore(cfg Config, deps Deps, sync func(*os.File) error) (*Store, error) {
	if strings.TrimSpace(cfg.Root) == "" || strings.ContainsRune(cfg.Root, 0) || cfg.SizeLimit < 1 || cfg.SizeLimit > domain.MaxObjectSize {
		return nil, errors.New("invalid local file configuration")
	}
	if nilMAC(deps.UploadMAC) || nilMAC(deps.ReadMAC) || deps.RuntimeNow == nil {
		return nil, errors.New("local file storage lacks signing dependencies")
	}
	life, cancel := context.WithCancel(context.Background())
	s := &Store{cfg: cfg, deps: deps, sync: sync, life: life, cancel: cancel}
	if err := s.openRoot(); err != nil {
		cancel()
		return nil, err
	}
	return s, nil
}

// openRoot opens the root, which it makes with the directories above it that
// are missing, and makes the two directories in it.
func (s *Store) openRoot() error {
	missing := missingDirectories(s.cfg.Root)
	if err := os.MkdirAll(s.cfg.Root, 0700); err != nil {
		return storageError("create root", err)
	}
	for _, made := range missing {
		if err := s.syncDirectory(os.Open(filepath.Dir(made))); err != nil {
			return err
		}
	}
	info, err := os.Lstat(s.cfg.Root)
	if err != nil {
		return storageError("inspect root", err)
	}
	if !info.IsDir() {
		return errors.New("local storage root must be a directory")
	}
	root, err := os.OpenRoot(s.cfg.Root)
	if err != nil {
		return storageError("open root", err)
	}
	for _, name := range []string{"objects", "tmp"} {
		if err := root.Mkdir(name, 0700); err != nil && !errors.Is(err, fs.ErrExist) {
			_ = root.Close()
			return storageError("create storage directory", err)
		}
		info, err := root.Lstat(name)
		if err != nil || !info.IsDir() {
			_ = root.Close()
			return errors.New("invalid local storage directory")
		}
	}
	if err := s.syncDirectory(root.Open(".")); err != nil {
		_ = root.Close()
		return err
	}
	s.root = root
	return nil
}

// missingDirectories are path and those above it that do not exist.
func missingDirectories(path string) []string {
	var missing []string
	for path = filepath.Clean(path); ; path = filepath.Dir(path) {
		if _, err := os.Stat(path); !errors.Is(err, fs.ErrNotExist) {
			return missing
		}
		missing = append(missing, path)
	}
}

// syncDirectory syncs and closes the directory that opening it gave: what was
// made in it, renamed into or out of it, or removed from it, survives a power
// cut only then. A file system that has no such thing answers that it does not
// support it, or EINVAL; it takes files all the same (SyncsDirectories).
func (s *Store) syncDirectory(directory *os.File, err error) error {
	if err != nil {
		return storageError("open directory to sync", err)
	}
	err = s.sync(directory)
	if errors.Is(err, errors.ErrUnsupported) || errors.Is(err, syscall.EINVAL) {
		s.noDirectorySync.Store(true)
		err = nil
	}
	return storageError("sync directory", errors.Join(err, directory.Close()))
}

// SyncsDirectories is whether the root's file system can sync a directory. On
// one that cannot, a power cut may take the files confirmed just before it.
func (s *Store) SyncsDirectories() bool { return !s.noDirectorySync.Load() }

func (s *Store) Close() error {
	s.closeOnce.Do(func() { s.closed.Store(true); s.cancel(); s.closeErr = storageError("close root", s.root.Close()) })
	return s.closeErr
}

// Each operation owns a root handle. Closing the store cancels operations but
// cannot invalidate the handle a failing upload still needs to remove its tmp.
func (s *Store) operation(ctx context.Context) (*os.Root, context.Context, func(), error) {
	if err := ctx.Err(); err != nil {
		return nil, nil, nil, err
	}
	if s.closed.Load() {
		return nil, nil, nil, storageError("begin operation", fs.ErrClosed)
	}
	root, err := s.root.OpenRoot(".")
	if err != nil {
		return nil, nil, nil, storageError("open operation root", err)
	}
	opCtx, cancel := context.WithCancel(ctx)
	stop := context.AfterFunc(s.life, cancel)
	return root, opCtx, func() { stop(); cancel(); _ = root.Close() }, nil
}

func storageError(operation string, err error) error {
	if err == nil {
		return nil
	}
	var pathErr *fs.PathError
	var linkErr *os.LinkError
	if errors.As(err, &pathErr) {
		err = pathErr.Err
	} else if errors.As(err, &linkErr) {
		err = linkErr.Err
	}
	return domain.StorageErrorf("local storage %s: %w", operation, err)
}

func nilMAC(mac app.MAC) bool {
	if mac == nil {
		return true
	}
	switch value := reflect.ValueOf(mac); value.Kind() {
	case reflect.Pointer, reflect.Map, reflect.Slice, reflect.Func, reflect.Chan, reflect.Interface:
		return value.IsNil()
	default:
		return false
	}
}
