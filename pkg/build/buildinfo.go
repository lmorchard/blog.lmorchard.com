package build

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"time"
)

// buildInfoFile is written at the root of every build so the client can show
// when the site was last deployed without rebuilding every page.
const buildInfoFile = "build-info.json"

// BuildInfo is the document served as build-info.json.
type BuildInfo struct {
	// BuiltAt is an RFC 3339 timestamp in UTC.
	BuiltAt string `json:"builtAt"`
}

// writeBuildInfo writes build-info.json into buildPath.
func writeBuildInfo(buildPath string, at time.Time) error {
	data, err := json.MarshalIndent(BuildInfo{BuiltAt: at.UTC().Format(time.RFC3339)}, "", "  ")
	if err != nil {
		return fmt.Errorf("failed to marshal build info: %w", err)
	}
	if err := os.WriteFile(filepath.Join(buildPath, buildInfoFile), data, 0644); err != nil {
		return fmt.Errorf("failed to write build info: %w", err)
	}
	return nil
}
