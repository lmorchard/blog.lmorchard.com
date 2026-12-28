package build

import (
	"encoding/json"
	"os"
	"path/filepath"
	"testing"
	"time"
)

func TestWriteBuildInfo(t *testing.T) {
	dir := t.TempDir()
	at := time.Date(2026, 12, 28, 1, 2, 3, 0, time.UTC)

	if err := writeBuildInfo(dir, at); err != nil {
		t.Fatalf("writeBuildInfo: %v", err)
	}

	raw, err := os.ReadFile(filepath.Join(dir, "build-info.json"))
	if err != nil {
		t.Fatalf("read build-info.json: %v", err)
	}

	var info BuildInfo
	if err := json.Unmarshal(raw, &info); err != nil {
		t.Fatalf("unmarshal build-info.json: %v", err)
	}

	if info.BuiltAt != "2026-12-28T01:02:03Z" {
		t.Fatalf("builtAt = %q, want %q", info.BuiltAt, "2026-12-28T01:02:03Z")
	}

	parsed, err := time.Parse(time.RFC3339, info.BuiltAt)
	if err != nil {
		t.Fatalf("builtAt is not RFC 3339: %v", err)
	}
	if !parsed.Equal(at) {
		t.Fatalf("builtAt parses to %v, want %v", parsed, at)
	}
}

func TestWriteBuildInfoConvertsToUTC(t *testing.T) {
	dir := t.TempDir()
	loc := time.FixedZone("UTC-8", -8*60*60)
	at := time.Date(2026, 12, 27, 17, 0, 0, 0, loc)

	if err := writeBuildInfo(dir, at); err != nil {
		t.Fatalf("writeBuildInfo: %v", err)
	}

	raw, err := os.ReadFile(filepath.Join(dir, "build-info.json"))
	if err != nil {
		t.Fatalf("read build-info.json: %v", err)
	}

	var info BuildInfo
	if err := json.Unmarshal(raw, &info); err != nil {
		t.Fatalf("unmarshal build-info.json: %v", err)
	}

	if info.BuiltAt != "2026-12-28T01:00:00Z" {
		t.Fatalf("builtAt = %q, want UTC-normalized 2026-12-28T01:00:00Z", info.BuiltAt)
	}
}
