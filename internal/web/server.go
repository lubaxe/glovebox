// Package web serves glovebox's HTTP API and web UI.
package web

import (
	"compress/gzip"
	"embed"
	"encoding/json"
	"io"
	"io/fs"
	"log/slog"
	"net/http"
	"path"
	"strconv"
	"strings"
	"sync"

	"github.com/lubaxe/glovebox/internal/clips"
	"github.com/lubaxe/glovebox/internal/sysinfo"
)

//go:embed ui
var uiFiles embed.FS

// StatusSource provides the system status shown by /api/status.
type StatusSource interface {
	Read() (sysinfo.Info, error)
}

// Server holds what the HTTP handlers need.
type Server struct {
	// Warnings, if set, returns what the web UI should warn about.
	Warnings func() []string
	Version  string
	Status   StatusSource
	Log      *slog.Logger
	// Drive, Snapshots and Clips are nil when the drive is disabled.
	Drive     Drive
	Snapshots SnapshotStore
	Clips     *clips.Library
	// Archive is nil when archiving is disabled.
	Archive Archive
	// Car and KeepAwake are nil when keep-awake is off.
	Car       Car
	KeepAwake KeepAwake
	// Setup is the setup page; Restart, if set, restarts Glovebox after
	// the settings are saved.
	Setup   Setup
	Restart func()
	// WiFi is nil where Glovebox doesn't manage Wi-Fi.
	WiFi WiFi
	// Update installs new releases.
	Update Updater
	// Encryption is nil when the drive is disabled.
	Encryption Encryption
	// Sizing is nil when the drive is disabled.
	Sizing Sizing
}

// Handler returns the HTTP handler for all routes.
func (s *Server) Handler() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/status", s.handleStatus)
	s.driveRoutes(mux)
	s.clipRoutes(mux)
	s.zipRoutes(mux)
	s.archiveRoutes(mux)
	s.carRoutes(mux)
	s.setupRoutes(mux)
	s.wifiRoutes(mux)
	s.updateRoutes(mux)
	s.encryptionRoutes(mux)
	s.storageRoutes(mux)
	ui, err := fs.Sub(uiFiles, "ui")
	if err != nil {
		panic(err) // the embedded directory is always there
	}
	files := http.FileServerFS(ui)
	etag := ""
	if s.Version != "" && s.Version != "dev" {
		etag = `W/"` + s.Version + `"`
	}
	mux.HandleFunc("GET /", func(w http.ResponseWriter, r *http.Request) {
		// The embedded files have no modification time, so without this a
		// browser may keep showing the UI from before an update. A version
		// ETag lets browsers revalidate with 304 Not Modified instead of
		// re-downloading the UI on every visit over Wi-Fi.
		w.Header().Set("Cache-Control", "no-cache")
		if etag != "" {
			w.Header().Set("ETag", etag)
			if ifNoneMatch(r.Header.Get("If-None-Match"), etag) {
				w.WriteHeader(http.StatusNotModified)
				return
			}
		}
		files.ServeHTTP(w, r)
	})
	return gzipMiddleware(mux)
}

func ifNoneMatch(header, etag string) bool {
	if header == "" {
		return false
	}
	for _, part := range strings.Split(header, ",") {
		tag := strings.TrimSpace(part)
		if tag == "*" || tag == etag || strings.TrimPrefix(tag, "W/") == strings.TrimPrefix(etag, "W/") {
			return true
		}
	}
	return false
}

var gzipPool = sync.Pool{
	New: func() any {
		w, _ := gzip.NewWriterLevel(io.Discard, gzip.BestSpeed)
		return w
	},
}

// acceptsGzip reports whether an Accept-Encoding header allows gzip.
// An explicit gzip entry wins over a wildcard, and q=0 means the client
// refuses that coding.
func acceptsGzip(header string) bool {
	wildcard := false
	for _, part := range strings.Split(header, ",") {
		fields := strings.Split(part, ";")
		token := strings.ToLower(strings.TrimSpace(fields[0]))
		if token != "gzip" && token != "*" {
			continue
		}
		q := 1.0
		for _, param := range fields[1:] {
			name, value, ok := strings.Cut(strings.TrimSpace(param), "=")
			if ok && strings.EqualFold(name, "q") {
				if parsed, err := strconv.ParseFloat(strings.TrimSpace(value), 64); err == nil {
					q = parsed
				}
			}
		}
		if token == "gzip" {
			return q > 0
		}
		wildcard = q > 0
	}
	return wildcard
}

// shouldGzip reports whether a request path benefits from gzip compression.
// Already-compressed video, thumbnails and zip archives are skipped.
func shouldGzip(r *http.Request) bool {
	if r.Method != http.MethodGet {
		return false
	}
	if !acceptsGzip(strings.Join(r.Header.Values("Accept-Encoding"), ",")) || r.Header.Get("Range") != "" {
		return false
	}
	p := r.URL.Path
	if strings.HasPrefix(p, "/media/") || strings.HasSuffix(p, "/zip") {
		return false
	}
	if strings.HasPrefix(p, "/api/") {
		return true
	}
	switch strings.ToLower(path.Ext(p)) {
	case "", ".html", ".js", ".css", ".svg", ".json":
		return true
	}
	return false
}

type gzipResponseWriter struct {
	http.ResponseWriter
	gz          *gzip.Writer
	wroteHeader bool
	compressed  bool
}

func (w *gzipResponseWriter) WriteHeader(code int) {
	if w.wroteHeader {
		return
	}
	w.wroteHeader = true
	// Don't compress empty or error-less 304/204 responses, or responses already encoded.
	if code == http.StatusNoContent || code == http.StatusNotModified || w.Header().Get("Content-Encoding") != "" {
		w.ResponseWriter.WriteHeader(code)
		return
	}
	w.compressed = true
	w.Header().Set("Content-Encoding", "gzip")
	w.Header().Add("Vary", "Accept-Encoding")
	w.Header().Del("Content-Length")
	w.ResponseWriter.WriteHeader(code)
}

func (w *gzipResponseWriter) Write(p []byte) (int, error) {
	if !w.wroteHeader {
		w.WriteHeader(http.StatusOK)
	}
	if !w.compressed {
		return w.ResponseWriter.Write(p)
	}
	if w.gz == nil {
		w.gz = gzipPool.Get().(*gzip.Writer)
		w.gz.Reset(w.ResponseWriter)
	}
	return w.gz.Write(p)
}

func (w *gzipResponseWriter) close() {
	if w.gz != nil {
		_ = w.gz.Close()
		w.gz.Reset(io.Discard)
		gzipPool.Put(w.gz)
		w.gz = nil
	}
}

func gzipMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !shouldGzip(r) {
			next.ServeHTTP(w, r)
			return
		}
		gw := &gzipResponseWriter{ResponseWriter: w}
		defer gw.close()
		next.ServeHTTP(gw, r)
	})
}

type statusResponse struct {
	Warnings []string     `json:"warnings,omitempty"`
	Version  string       `json:"version"`
	System   sysinfo.Info `json:"system"`
}

func (s *Server) handleStatus(w http.ResponseWriter, r *http.Request) {
	info, err := s.Status.Read()
	if err != nil {
		s.Log.Error("reading system status", "err", err)
		http.Error(w, "couldn't read system status", http.StatusInternalServerError)
		return
	}
	resp := statusResponse{Version: s.Version, System: info}
	if s.Warnings != nil {
		resp.Warnings = s.Warnings()
	}
	writeJSON(w, resp)
}

func writeJSON(w http.ResponseWriter, v any) {
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(v)
}
