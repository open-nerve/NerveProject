package local

import (
	"context"
	"errors"
	"io"
	"os"

	"github.com/open-nerve/NerveProject/server/internal/modules/asset/app"
	"github.com/open-nerve/NerveProject/server/internal/modules/asset/domain"
)

func (s *Store) List(ctx context.Context, token string, limit int) (app.ObjectPage, error) {
	after, err := parseInventoryToken(token, "objects", limit)
	if err != nil {
		return app.ObjectPage{}, err
	}
	root, ctx, finish, err := s.operation(ctx)
	if err != nil {
		return app.ObjectPage{}, err
	}
	defer finish()
	dir, err := openInventoryDirectory(root, "objects")
	if err != nil {
		return app.ObjectPage{}, err
	}
	defer func() { _ = dir.Close() }()
	names, err := directoryPage(ctx, dir, after, limit, objectName)
	if err != nil {
		return app.ObjectPage{}, domain.StorageErrorf("objects: %w", err)
	}
	page := app.ObjectPage{Objects: make([]domain.ObjectInfo, 0, min(limit, len(names)))}
	for _, name := range names[:min(limit, len(names))] {
		if err := ctx.Err(); err != nil {
			return app.ObjectPage{}, err
		}
		key := domain.ObjectKey(name)
		info, err := s.listed(ctx, root, key)
		if err != nil {
			// The directory is told by the asset it is of, which its name begins
			// with: whole object keys stay out of the log.
			return app.ObjectPage{}, domain.StorageErrorf("objects/%c-%x-*: %w", key.Kind(), [16]byte(key.AssetID()), err)
		}
		page.Objects = append(page.Objects, info)
	}
	if len(names) > limit {
		page.Next = inventoryToken("objects", names[limit-1])
	}
	if err := ctx.Err(); err != nil {
		return app.ObjectPage{}, err
	}
	return page, nil
}

// listed is the object key as the inventory tells of it. One with both its
// files is as Inspect says. One that lacks a file or both is what a deletion
// cut short leaves, for an object is published whole: it is told by its key and
// the moment its directory last changed, which is all its clean-up goes by.
func (s *Store) listed(ctx context.Context, root *os.Root, key domain.ObjectKey) (domain.ObjectInfo, error) {
	dir, err := openInventoryDirectory(root, "objects/"+string(key))
	if err != nil {
		return domain.ObjectInfo{}, err
	}
	defer func() { _ = dir.Close() }()
	entries, err := dir.ReadDir(3)
	if err != nil && !errors.Is(err, io.EOF) {
		return domain.ObjectInfo{}, storageError("inspect object layout", err)
	}
	for _, entry := range entries { // of three, one at least is not nerve's
		if entry.Name() != "data" && entry.Name() != "meta.json" {
			return domain.ObjectInfo{}, domain.StorageErrorf("invalid local object file %.100q", entry.Name())
		}
		if !entry.Type().IsRegular() {
			return domain.ObjectInfo{}, domain.StorageErrorf("local object data must be a regular file")
		}
	}
	if len(entries) == 2 {
		return s.Inspect(ctx, key)
	}
	info, err := dir.Stat()
	if err != nil {
		return domain.ObjectInfo{}, storageError("inspect object age", err)
	}
	return domain.ObjectInfo{Key: key, ModifiedAt: info.ModTime().UTC()}, nil
}

func objectName(name string) bool {
	_, err := domain.ParseObjectKey(name)
	return err == nil
}
