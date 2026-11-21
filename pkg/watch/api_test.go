package watch

import (
	"bytes"
	"encoding/json"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"
)

func TestDevAPIEndpoints(t *testing.T) {
	tempDir := t.TempDir()
	postsDir := filepath.Join(tempDir, "content", "posts")
	editorDir := filepath.Join(tempDir, "editor")
	if err := os.MkdirAll(postsDir, 0755); err != nil {
		t.Fatal(err)
	}
	if err := os.MkdirAll(editorDir, 0755); err != nil {
		t.Fatal(err)
	}

	// Create a test post
	postContent := "---\ntitle: \"Test Post\"\ndate: 2026-11-17 12:00:00 -0800\n---\n\nHello World\n"
	postFile := filepath.Join(postsDir, "test-post.md")
	if err := os.WriteFile(postFile, []byte(postContent), 0644); err != nil {
		t.Fatal(err)
	}

	// Create editor index.html
	editorHTML := "<html><body>Editor</body></html>"
	if err := os.WriteFile(filepath.Join(editorDir, "index.html"), []byte(editorHTML), 0644); err != nil {
		t.Fatal(err)
	}

	hub := NewLiveReloadHub()
	fallback := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusTeapot)
	})
	handler := hub.AttachDevAPI(postsDir, editorDir, fallback)

	// 1. Test GET /__editor/
	req := httptest.NewRequest(http.MethodGet, "/__editor/", nil)
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Errorf("Expected 200 for /__editor/, got %d", rec.Code)
	}
	if rec.Body.String() != editorHTML {
		t.Errorf("Expected %q, got %q", editorHTML, rec.Body.String())
	}

	// 2. Test GET /__api/post
	req = httptest.NewRequest(http.MethodGet, "/__api/post?path=test-post.md", nil)
	rec = httptest.NewRecorder()
	handler.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Errorf("Expected 200 for GET /__api/post, got %d", rec.Code)
	}
	var getResp PostPayload
	if err := json.NewDecoder(rec.Body).Decode(&getResp); err != nil {
		t.Fatalf("Failed to decode GET response: %v", err)
	}
	if getResp.Content != postContent {
		t.Errorf("Expected content %q, got %q", postContent, getResp.Content)
	}

	// 3. Test POST /__api/post
	updatedContent := "---\ntitle: \"Test Post Updated\"\n---\n\nUpdated Content\n"
	bodyBytes, _ := json.Marshal(PostPayload{
		Path:    "test-post.md",
		Content: updatedContent,
	})
	req = httptest.NewRequest(http.MethodPost, "/__api/post", bytes.NewReader(bodyBytes))
	rec = httptest.NewRecorder()
	handler.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Errorf("Expected 200 for POST /__api/post, got %d", rec.Code)
	}

	// Verify disk was updated
	diskBytes, err := os.ReadFile(postFile)
	if err != nil {
		t.Fatalf("Failed to read post file after update: %v", err)
	}
	if string(diskBytes) != updatedContent {
		t.Errorf("Expected disk content %q, got %q", updatedContent, string(diskBytes))
	}

	// 4. Test path traversal rejection
	req = httptest.NewRequest(http.MethodGet, "/__api/post?path=../../etc/passwd", nil)
	rec = httptest.NewRecorder()
	handler.ServeHTTP(rec, req)
	if rec.Code == http.StatusOK {
		t.Errorf("Expected error for path traversal, got 200")
	}

	// 5. Test POST /__api/upload
	bundleDir := filepath.Join(postsDir, "2026", "2026-11-17-test-bundle")
	if err := os.MkdirAll(bundleDir, 0755); err != nil {
		t.Fatal(err)
	}
	bundlePost := filepath.Join(bundleDir, "index.md")
	if err := os.WriteFile(bundlePost, []byte("---\ntitle: Bundle\n---\n"), 0644); err != nil {
		t.Fatal(err)
	}

	var uploadBuf bytes.Buffer
	mw := multipart.NewWriter(&uploadBuf)
	_ = mw.WriteField("path", bundlePost)
	part, _ := mw.CreateFormFile("file", "test-image.png")
	part.Write([]byte("fake-png-bytes"))
	mw.Close()

	req = httptest.NewRequest(http.MethodPost, "/__api/upload", &uploadBuf)
	req.Header.Set("Content-Type", mw.FormDataContentType())
	rec = httptest.NewRecorder()
	handler.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("Expected 200 for upload, got %d: %s", rec.Code, rec.Body.String())
	}

	var uploadResp UploadResult
	if err := json.NewDecoder(rec.Body).Decode(&uploadResp); err != nil {
		t.Fatalf("Failed to decode upload response: %v", err)
	}
	if uploadResp.Filename != "test-image.png" || uploadResp.Src != "./test-image.png" {
		t.Errorf("Unexpected upload response: %+v", uploadResp)
	}

	// 6. Test GET /__api/asset
	req = httptest.NewRequest(http.MethodGet, "/__api/asset?path="+bundlePost+"&name=test-image.png", nil)
	rec = httptest.NewRecorder()
	handler.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Errorf("Expected 200 for /__api/asset, got %d", rec.Code)
	}
	if rec.Body.String() != "fake-png-bytes" {
		t.Errorf("Expected fake-png-bytes, got %q", rec.Body.String())
	}

	// 7. Test fallback passes through
	req = httptest.NewRequest(http.MethodGet, "/other-page", nil)
	rec = httptest.NewRecorder()
	handler.ServeHTTP(rec, req)
	if rec.Code != http.StatusTeapot {
		t.Errorf("Expected teapot fallback, got %d", rec.Code)
	}
}
