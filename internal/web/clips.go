package web

import (
	"container/list"
	"errors"
	"io"
	"io/fs"
	"mime"
	"net/http"
	"path"
	"strings"
	"sync"

	"github.com/lubaxe/glovebox/internal/clips"
	"github.com/lubaxe/glovebox/internal/mp4fix"
)

type layoutKey struct {
	snapshot  string
	path      string
	size      int64
	keyframes bool
}

type layoutEntry struct {
	key    layoutKey
	layout *mp4fix.Layout
}

// layoutCache is a small bounded LRU cache of parsed MP4 layouts so HTTP range
// requests across six cameras don't re-read and rewrite 'moov' on every chunk.
type layoutCache struct {
	mu    sync.Mutex
	max   int
	items map[layoutKey]*list.Element
	order *list.List
}

func newLayoutCache(max int) *layoutCache {
	return &layoutCache{max: max, items: make(map[layoutKey]*list.Element, max), order: list.New()}
}

func (c *layoutCache) get(k layoutKey) (*mp4fix.Layout, bool) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if el, ok := c.items[k]; ok {
		c.order.MoveToFront(el)
		return el.Value.(*layoutEntry).layout, true
	}
	return nil, false
}

func (c *layoutCache) put(k layoutKey, l *mp4fix.Layout) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if el, ok := c.items[k]; ok {
		el.Value.(*layoutEntry).layout = l
		c.order.MoveToFront(el)
		return
	}
	el := c.order.PushFront(&layoutEntry{key: k, layout: l})
	c.items[k] = el
	for c.order.Len() > c.max {
		back := c.order.Back()
		c.order.Remove(back)
		delete(c.items, back.Value.(*layoutEntry).key)
	}
}

func (s *Server) clipRoutes(mux *http.ServeMux) {
	layouts := newLayoutCache(24)
	mux.HandleFunc("GET /api/telemetry/{snapshot}/{path...}", s.needClips(s.handleTelemetry))
	mux.HandleFunc("GET /api/events", s.needClips(s.handleEvents))
	mux.HandleFunc("GET /api/events/{kind}/{id}", s.needClips(s.handleEvent))
	mux.HandleFunc("GET /api/recent", s.needClips(s.handleRecent))
	mux.HandleFunc("GET /media/{snapshot}/{path...}", s.needClips(func(w http.ResponseWriter, r *http.Request) {
		s.handleMedia(w, r, layouts)
	}))
}

// needClips makes sure the index is current before the handler runs.
func (s *Server) needClips(h http.HandlerFunc) http.HandlerFunc {
	return s.needDrive(func(w http.ResponseWriter, r *http.Request) {
		if s.Clips == nil {
			http.Error(w, "clip index unavailable", http.StatusServiceUnavailable)
			return
		}
		if _, err := s.Clips.Refresh(); err != nil {
			s.fail(w, "listing snapshots", err)
			return
		}
		h(w, r)
	})
}

func (s *Server) handleEvents(w http.ResponseWriter, r *http.Request) {
	kind := r.URL.Query().Get("kind")
	if kind == "" {
		kind = clips.Sentry
	}
	if kind != clips.Sentry && kind != clips.Saved {
		http.Error(w, "kind must be sentry or saved", http.StatusBadRequest)
		return
	}
	writeJSON(w, s.Clips.Events(kind))
}

func (s *Server) handleEvent(w http.ResponseWriter, r *http.Request) {
	encrypted := r.URL.Query().Get("encrypted") == "1"
	ev, ok := s.Clips.Event(r.PathValue("kind"), r.PathValue("id"), encrypted)
	if !ok {
		http.Error(w, "no such event", http.StatusNotFound)
		return
	}
	writeJSON(w, ev)
}

func (s *Server) handleRecent(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, s.Clips.Recent())
}

// handleMedia serves a clip, thumbnail or event.json from a snapshot; with
// ?keyframes, a clip's keyframes only. Only
// files in the index can be served, so the rest of the drive (and the Pi)
// isn't reachable through this route.
func (s *Server) handleMedia(w http.ResponseWriter, r *http.Request, layouts *layoutCache) {
	snap := r.PathValue("snapshot")
	rel := r.PathValue("path")
	f, err := s.Clips.OpenCurrent(snap, rel)
	if errors.Is(err, clips.ErrNotFound) || errors.Is(err, fs.ErrNotExist) {
		http.Error(w, "no such file", http.StatusNotFound)
		return
	}
	if err != nil {
		s.fail(w, "opening file", err)
		return
	}
	defer f.Close()
	fi, err := f.Stat()
	if err != nil {
		s.fail(w, "reading file", err)
		return
	}

	name := path.Base(rel)
	if r.URL.Query().Has("download") {
		w.Header().Set("Content-Disposition", mime.FormatMediaType("attachment", map[string]string{"filename": name}))
	}
	// Files in a snapshot never change.
	w.Header().Set("Cache-Control", "private, max-age=86400, immutable")

	var content io.ReadSeeker = f
	if strings.HasSuffix(name, ".mp4") {
		wantKeys := r.URL.Query().Has("keyframes")
		key := layoutKey{snapshot: snap, path: rel, size: fi.Size(), keyframes: wantKeys}
		layout, ok := layouts.get(key)
		if !ok {
			if wantKeys {
				// low-bandwidth playback: 2 frames a second
				layout, err = mp4fix.NewKeyframesLayout(f, fi.Size())
				if errors.Is(err, mp4fix.ErrNoKeyframes) {
					http.Error(w, err.Error(), http.StatusUnprocessableEntity)
					return
				}
			} else {
				layout, err = mp4fix.NewLayout(f, fi.Size())
			}
			if err != nil {
				s.fail(w, "reading mp4", err)
				return
			}
			layouts.put(key, layout)
		}
		content = layout.Open(f)
	}
	http.ServeContent(w, r, name, fi.ModTime(), content)
}
