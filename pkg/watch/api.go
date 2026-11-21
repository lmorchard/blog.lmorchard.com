package watch

import (
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strings"

	"blog-ssg/pkg/post"
)

// PostPayload represents the JSON request/response for reading/writing a post.
type PostPayload struct {
	Path    string `json:"path"`
	URL     string `json:"url,omitempty"`
	Content string `json:"content"`
}

// PostSummary represents a brief descriptor of a post for listing.
type PostSummary struct {
	Path  string `json:"path"`
	URL   string `json:"url,omitempty"`
	Title string `json:"title"`
	Date  string `json:"date"`
	Slug  string `json:"slug"`
	Draft bool   `json:"draft"`
}

// UploadResult represents the JSON response after an asset upload.
type UploadResult struct {
	OK       bool   `json:"ok"`
	Filename string `json:"filename"`
	Src      string `json:"src"`
	URL      string `json:"url"`
	AssetURL string `json:"assetUrl"`
	Bytes    int64  `json:"bytes"`
}

// AttachDevAPI wraps the given handler with /__api/ and /__editor/ endpoints.
func (h *LiveReloadHub) AttachDevAPI(postsDir string, editorDir string, fallback http.Handler) http.Handler {
	editorFS := http.StripPrefix("/__editor", http.FileServer(http.Dir(editorDir)))

	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		// 1. Editor static assets
		if strings.HasPrefix(r.URL.Path, "/__editor") {
			w.Header().Set("Cache-Control", "no-cache, no-store, must-revalidate")
			// If requesting /__editor or /__editor/, serve index.html
			if r.URL.Path == "/__editor" {
				http.Redirect(w, r, "/__editor/", http.StatusFound)
				return
			}
			editorFS.ServeHTTP(w, r)
			return
		}

		// 2. Dev API endpoints
		if strings.HasPrefix(r.URL.Path, "/__api/") {
			w.Header().Set("Content-Type", "application/json")
			w.Header().Set("Cache-Control", "no-cache, no-store, must-revalidate")

			switch r.URL.Path {
			case "/__api/posts":
				if r.Method != http.MethodGet && r.Method != http.MethodHead {
					http.Error(w, `{"error":"Method not allowed"}`, http.StatusMethodNotAllowed)
					return
				}
				allPosts, err := post.LoadAllPosts(postsDir, "", true)
				if err != nil {
					http.Error(w, fmt.Sprintf(`{"error":%q}`, err.Error()), http.StatusInternalServerError)
					return
				}
				var summaries []PostSummary
				for _, p := range allPosts {
					postURL := "/" + strings.Trim(p.Path, "/") + "/"
					summaries = append(summaries, PostSummary{
						Path:  p.SourceFile,
						URL:   postURL,
						Title: p.Title,
						Date:  p.Date.Format("2006-01-02 15:04"),
						Slug:  p.Slug,
						Draft: p.Draft,
					})
				}
				_ = json.NewEncoder(w).Encode(summaries)
				return

			case "/__api/post":
				switch r.Method {
				case http.MethodGet, http.MethodHead:
					relPath := r.URL.Query().Get("path")
					if relPath == "" {
						http.Error(w, `{"error":"Missing 'path' query parameter"}`, http.StatusBadRequest)
						return
					}
					targetPath, err := resolveContentPath(postsDir, relPath)
					if err != nil {
						http.Error(w, fmt.Sprintf(`{"error":%q}`, err.Error()), http.StatusNotFound)
						return
					}
					content, err := os.ReadFile(targetPath)
					if err != nil {
						http.Error(w, fmt.Sprintf(`{"error":%q}`, err.Error()), http.StatusNotFound)
						return
					}

					var postURL string
					parsedPosts, err := post.ParsePostFile(targetPath, "")
					if err == nil && len(parsedPosts) > 0 {
						postURL = "/" + strings.Trim(parsedPosts[0].Path, "/") + "/"
					}

					_ = json.NewEncoder(w).Encode(PostPayload{
						Path:    targetPath,
						URL:     postURL,
						Content: string(content),
					})
					return

				case http.MethodPost:
					var payload PostPayload
					if err := json.NewDecoder(r.Body).Decode(&payload); err != nil {
						http.Error(w, fmt.Sprintf(`{"error":"Invalid JSON: %s"}`, err.Error()), http.StatusBadRequest)
						return
					}
					if payload.Path == "" {
						http.Error(w, `{"error":"Missing 'path' in body"}`, http.StatusBadRequest)
						return
					}
					targetPath, err := sanitizeContentPath(postsDir, payload.Path)
					if err != nil {
						http.Error(w, fmt.Sprintf(`{"error":%q}`, err.Error()), http.StatusBadRequest)
						return
					}
					if err := os.WriteFile(targetPath, []byte(payload.Content), 0644); err != nil {
						http.Error(w, fmt.Sprintf(`{"error":%q}`, err.Error()), http.StatusInternalServerError)
						return
					}
					_ = json.NewEncoder(w).Encode(map[string]interface{}{
						"ok":    true,
						"path":  targetPath,
						"bytes": len(payload.Content),
					})
					return

				default:
					http.Error(w, `{"error":"Method not allowed"}`, http.StatusMethodNotAllowed)
					return
				}

			case "/__api/asset":
				if r.Method != http.MethodGet && r.Method != http.MethodHead {
					http.Error(w, `{"error":"Method not allowed"}`, http.StatusMethodNotAllowed)
					return
				}
				relPath := r.URL.Query().Get("path")
				name := r.URL.Query().Get("name")
				if relPath == "" || name == "" {
					http.Error(w, `{"error":"Missing 'path' or 'name' parameter"}`, http.StatusBadRequest)
					return
				}
				targetPath, err := resolveContentPath(postsDir, relPath)
				if err != nil {
					http.Error(w, fmt.Sprintf(`{"error":%q}`, err.Error()), http.StatusNotFound)
					return
				}
				dir := filepath.Dir(targetPath)
				safeName := filepath.Base(name)
				assetPath := filepath.Join(dir, safeName)
				if _, err := os.Stat(assetPath); err != nil {
					http.Error(w, `{"error":"Asset not found"}`, http.StatusNotFound)
					return
				}
				http.ServeFile(w, r, assetPath)
				return

			case "/__api/upload":
				if r.Method != http.MethodPost {
					http.Error(w, `{"error":"Method not allowed"}`, http.StatusMethodNotAllowed)
					return
				}
				if err := r.ParseMultipartForm(32 << 20); err != nil {
					http.Error(w, fmt.Sprintf(`{"error":"Parse multipart error: %s"}`, err.Error()), http.StatusBadRequest)
					return
				}
				postPath := r.FormValue("path")
				if postPath == "" {
					http.Error(w, `{"error":"Missing 'path' form value"}`, http.StatusBadRequest)
					return
				}
				targetPath, err := resolveContentPath(postsDir, postPath)
				if err != nil {
					http.Error(w, fmt.Sprintf(`{"error":%q}`, err.Error()), http.StatusNotFound)
					return
				}
				file, header, err := r.FormFile("file")
				if err != nil {
					http.Error(w, fmt.Sprintf(`{"error":"FormFile error: %s"}`, err.Error()), http.StatusBadRequest)
					return
				}
				defer file.Close()

				dir := filepath.Dir(targetPath)
				safeName := filepath.Base(header.Filename)
				destPath := filepath.Join(dir, safeName)
				out, err := os.Create(destPath)
				if err != nil {
					http.Error(w, fmt.Sprintf(`{"error":"Create file error: %s"}`, err.Error()), http.StatusInternalServerError)
					return
				}
				defer out.Close()

				n, err := io.Copy(out, file)
				if err != nil {
					http.Error(w, fmt.Sprintf(`{"error":"Write file error: %s"}`, err.Error()), http.StatusInternalServerError)
					return
				}

				var postURL string
				parsedPosts, err := post.ParsePostFile(targetPath, "")
				if err == nil && len(parsedPosts) > 0 {
					postURL = "/" + strings.Trim(parsedPosts[0].Path, "/") + "/"
				}

				_ = json.NewEncoder(w).Encode(UploadResult{
					OK:       true,
					Filename: safeName,
					Src:      "./" + safeName,
					URL:      postURL + safeName,
					AssetURL: fmt.Sprintf("/__api/asset?path=%s&name=%s", url.QueryEscape(targetPath), url.QueryEscape(safeName)),
					Bytes:    n,
				})
				return
			}

			http.NotFound(w, r)
			return
		}

		// Fallback to LiveReloadHub / file server
		fallback.ServeHTTP(w, r)
	})
}

// sanitizeContentPath verifies the path is safe and inside allowed content paths.
func sanitizeContentPath(postsDir, rawPath string) (string, error) {
	clean := filepath.Clean(rawPath)
	if strings.HasPrefix(clean, "..") || filepath.IsAbs(clean) {
		return "", fmt.Errorf("invalid path: %s", rawPath)
	}

	cleanPostsDir := filepath.Clean(postsDir)
	var fullPath string
	if strings.HasPrefix(clean, cleanPostsDir) || strings.HasPrefix(clean, "content/pages") {
		fullPath = clean
	} else {
		fullPath = filepath.Join(cleanPostsDir, clean)
	}

	cleanFull := filepath.Clean(fullPath)
	if !strings.HasPrefix(cleanFull, cleanPostsDir) && !strings.HasPrefix(cleanFull, "content/pages") {
		return "", fmt.Errorf("path outside content directory: %s", cleanFull)
	}

	return cleanFull, nil
}

// resolveContentPath resolves a path, URL, or slug to the actual markdown file on disk.
func resolveContentPath(postsDir, rawPath string) (string, error) {
	// First check direct sanitized path
	clean, err := sanitizeContentPath(postsDir, rawPath)
	if err == nil {
		if _, statErr := os.Stat(clean); statErr == nil {
			return clean, nil
		}
	}

	// Try matching by URL slug or path
	norm := strings.Trim(strings.TrimPrefix(rawPath, "/"), "/")
	norm = strings.TrimSuffix(norm, "/index.md")
	norm = strings.TrimSuffix(norm, "/index.html")
	norm = strings.TrimSuffix(norm, ".md")

	allPosts, err := post.LoadAllPosts(postsDir, "", true)
	if err == nil {
		lastPart := filepath.Base(norm)
		for _, p := range allPosts {
			if p.Slug == lastPart || strings.Contains(p.SourceFile, lastPart) || strings.HasSuffix(norm, p.Slug) {
				return p.SourceFile, nil
			}
		}
	}

	return "", fmt.Errorf("post not found: %s", rawPath)
}
