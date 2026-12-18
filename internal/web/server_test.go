package web

import (
	"compress/gzip"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/lubaxe/glovebox/internal/sysinfo"
)

type fakeStatus struct {
	info sysinfo.Info
	err  error
}

func (f fakeStatus) Read() (sysinfo.Info, error) { return f.info, f.err }

func newServer(status StatusSource) *httptest.Server {
	s := &Server{Version: "test", Status: status, Log: slog.New(slog.NewTextHandler(io.Discard, nil))}
	return httptest.NewServer(s.Handler())
}

func TestStatus(t *testing.T) {
	ts := newServer(fakeStatus{info: sysinfo.Info{Hostname: "glovebox", UptimeSec: 12}})
	defer ts.Close()

	resp, err := http.Get(ts.URL + "/api/status")
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("status = %d", resp.StatusCode)
	}
	var got statusResponse
	if err := json.NewDecoder(resp.Body).Decode(&got); err != nil {
		t.Fatal(err)
	}
	if got.Version != "test" || got.System.Hostname != "glovebox" || got.System.UptimeSec != 12 {
		t.Errorf("got %+v", got)
	}
}

func TestStatusError(t *testing.T) {
	ts := newServer(fakeStatus{err: errors.New("no /proc")})
	defer ts.Close()

	resp, err := http.Get(ts.URL + "/api/status")
	if err != nil {
		t.Fatal(err)
	}
	resp.Body.Close()
	if resp.StatusCode != http.StatusInternalServerError {
		t.Errorf("status = %d, want 500", resp.StatusCode)
	}
}

func TestStatusWarnings(t *testing.T) {
	warning := "Persistent boot protection setup failed; setup will retry on restart"
	server := &Server{Version: "test", Status: fakeStatus{}, Warnings: func() []string { return []string{warning} }}
	response := httptest.NewRecorder()
	server.Handler().ServeHTTP(response, httptest.NewRequest(http.MethodGet, "/api/status", nil))
	if response.Code != http.StatusOK {
		t.Fatalf("status = %d", response.Code)
	}
	var result statusResponse
	if err := json.NewDecoder(response.Body).Decode(&result); err != nil {
		t.Fatal(err)
	}
	if len(result.Warnings) != 1 || result.Warnings[0] != warning {
		t.Fatalf("warnings = %q", result.Warnings)
	}
}

func TestUnknownPath(t *testing.T) {
	ts := newServer(fakeStatus{})
	defer ts.Close()

	resp, err := http.Get(ts.URL + "/nope")
	if err != nil {
		t.Fatal(err)
	}
	resp.Body.Close()
	if resp.StatusCode != http.StatusNotFound {
		t.Errorf("status = %d, want 404", resp.StatusCode)
	}
}

func TestGzipAndETag(t *testing.T) {
	s := &Server{Version: "v0.9.1", Status: fakeStatus{info: sysinfo.Info{Hostname: "glovebox"}}, Log: slog.New(slog.NewTextHandler(io.Discard, nil))}
	h := s.Handler()

	// JSON API compresses when client accepts gzip.
	req := httptest.NewRequest(http.MethodGet, "/api/status", nil)
	req.Header.Set("Accept-Encoding", "gzip")
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Header().Get("Content-Encoding") != "gzip" {
		t.Fatalf("Content-Encoding = %q, want gzip", rec.Header().Get("Content-Encoding"))
	}
	zr, err := gzip.NewReader(rec.Body)
	if err != nil {
		t.Fatal(err)
	}
	var got statusResponse
	if err := json.NewDecoder(zr).Decode(&got); err != nil {
		t.Fatal(err)
	}
	zr.Close()
	if got.Version != "v0.9.1" || got.System.Hostname != "glovebox" {
		t.Fatalf("decoded = %+v", got)
	}

	// Static UI returns ETag and honours If-None-Match with 304.
	req = httptest.NewRequest(http.MethodGet, "/app.js", nil)
	rec = httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	etag := rec.Header().Get("ETag")
	if rec.Code != http.StatusOK || etag == "" {
		t.Fatalf("code=%d etag=%q", rec.Code, etag)
	}
	req = httptest.NewRequest(http.MethodGet, "/app.js", nil)
	req.Header.Set("If-None-Match", etag)
	req.Header.Set("Accept-Encoding", "gzip")
	rec = httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusNotModified {
		t.Fatalf("code = %d, want 304", rec.Code)
	}
	if rec.Header().Get("Content-Encoding") != "" {
		t.Fatalf("304 should not set Content-Encoding, got %q", rec.Header().Get("Content-Encoding"))
	}
}

func TestShouldGzipAcceptEncoding(t *testing.T) {
	for _, tc := range []struct {
		accept string
		want   bool
	}{
		{"gzip", true},
		{"gzip, deflate, br", true},
		{"br, gzip;q=0.5", true},
		{"GZIP", true},
		{"*", true},
		{"gzip;q=0", false},
		{"gzip; q=0.0", false},
		{"br, gzip;q=0, *;q=0.5", false},
		{"*;q=0", false},
		{"xgzip", false},
		{"deflate", false},
		{"", false},
	} {
		req := httptest.NewRequest(http.MethodGet, "/api/status", nil)
		if tc.accept != "" {
			req.Header.Set("Accept-Encoding", tc.accept)
		}
		if got := shouldGzip(req); got != tc.want {
			t.Errorf("Accept-Encoding %q: shouldGzip = %v, want %v", tc.accept, got, tc.want)
		}
	}

	// A client refusing gzip gets a plain response, not a gzipped one.
	s := &Server{Version: "test", Status: fakeStatus{}, Log: slog.New(slog.NewTextHandler(io.Discard, nil))}
	req := httptest.NewRequest(http.MethodGet, "/api/status", nil)
	req.Header.Set("Accept-Encoding", "gzip;q=0")
	rec := httptest.NewRecorder()
	s.Handler().ServeHTTP(rec, req)
	if got := rec.Header().Get("Content-Encoding"); got != "" {
		t.Errorf("Content-Encoding = %q, want none for gzip;q=0", got)
	}
}
