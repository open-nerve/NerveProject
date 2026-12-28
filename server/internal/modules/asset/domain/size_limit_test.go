package domain_test

import (
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"testing"

	"github.com/open-nerve/NerveProject/server/internal/modules/asset/domain"
	"github.com/open-nerve/NerveProject/server/internal/platform/config"
)

// The largest file is written down once in each place that can take it from no
// other: this package, the platform's config, the column's check, the contract,
// the web app and the stories' storage fixture. One left behind refuses files the others take: the web app
// would upload one and then not download it.
func TestTheSizeLimitIsTheSameEverywhere(t *testing.T) {
	if config.MaxFileSize != domain.MaxObjectSize {
		t.Errorf("config.MaxFileSize = %d; want MaxObjectSize, %d", config.MaxFileSize, domain.MaxObjectSize)
	}
	for _, written := range []struct {
		path, pattern string
	}{
		{"server/migrations/sql/00034_asset_file_assets.sql", `\bsize BETWEEN 1 AND (\d+)\)`},
		{"api/modules/asset.yaml", `(?m)^        size:\n +type: integer\n +format: int64\n +minimum: 1\n +maximum: (\d+)$`},
		{"web/apps/web/core/lib/asset-download.ts", `\basset\.size > (\d+)\)`},
		{"server/tools/s3fixture/operations.go", `\bmaxSize = (\d+)\b`},
		{"server/configs/config.yaml", `单文件 1–(\d+) 字节的上限`},
	} {
		t.Run(written.path, func(t *testing.T) {
			text, err := os.ReadFile(filepath.Join("../../../../..", written.path))
			if err != nil {
				t.Error(err)
				return
			}
			found := regexp.MustCompile(written.pattern).FindAllSubmatch(text, -1)
			if len(found) != 1 {
				t.Errorf("the size limit found %d times; want once", len(found))
				return
			}
			if limit, err := strconv.ParseInt(string(found[0][1]), 10, 64); err != nil || limit != domain.MaxObjectSize {
				t.Errorf("the size limit is %s; want %d", found[0][1], domain.MaxObjectSize)
			}
		})
	}
}
