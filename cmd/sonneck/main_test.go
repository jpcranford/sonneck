package main

import (
	"context"
	"database/sql"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/jpcranford/sonneck/internal/db"
)

// Told to stop mid-request, the server finishes it, and closing the database
// then leaves sonneck.sqlite whole by itself: no -wal beside it, and the
// request's change in the main file.
func TestServe_StopsCleanly(t *testing.T) {
	path := filepath.Join(t.TempDir(), "sonneck.sqlite")
	conn, err := db.Open(path)
	if err != nil {
		t.Fatal(err)
	}
	started := make(chan struct{})
	base, stop, stopped := startServe(t, 5*time.Second, func(w http.ResponseWriter, r *http.Request) {
		close(started)
		time.Sleep(200 * time.Millisecond)
		if _, err := conn.ExecContext(r.Context(), `INSERT INTO people (name) VALUES ('Clara')`); err != nil {
			w.WriteHeader(http.StatusInternalServerError)
		}
	})

	status := make(chan int, 1)
	go func() {
		resp, err := http.Get(base)
		if err != nil {
			status <- 0
			return
		}
		resp.Body.Close()
		status <- resp.StatusCode
	}()
	<-started
	stop()
	if got := <-status; got != http.StatusOK {
		t.Errorf("request running at the stop got status %d, want 200", got)
	}
	if err := <-stopped; err != nil {
		t.Fatalf("serve: %v", err)
	}
	if err := conn.Close(); err != nil {
		t.Fatal(err)
	}

	if _, err := os.Stat(path + "-wal"); !os.IsNotExist(err) {
		t.Errorf("-wal file still there after a clean stop (stat error: %v)", err)
	}
	alone, err := sql.Open("sqlite", "file:"+path+"?mode=ro&immutable=1")
	if err != nil {
		t.Fatal(err)
	}
	defer alone.Close()
	var n int
	if err := alone.QueryRow(`SELECT COUNT(*) FROM people WHERE name = 'Clara'`).Scan(&n); err != nil || n != 1 {
		t.Errorf("people in the main file = %d (%v), want 1", n, err)
	}
}

// A request that takes too long is cut off rather than holding up the stop.
func TestServe_CutsOffSlowRequests(t *testing.T) {
	started, cutOff := make(chan struct{}), make(chan struct{})
	base, stop, stopped := startServe(t, 50*time.Millisecond, func(_ http.ResponseWriter, r *http.Request) {
		close(started)
		<-r.Context().Done()
		close(cutOff)
	})
	go func() {
		if resp, err := http.Get(base); err == nil {
			resp.Body.Close()
		}
	}()
	<-started
	stop()
	select {
	case <-cutOff:
	case <-time.After(5 * time.Second):
		t.Fatal("the slow request was never cut off")
	}
	if err := <-stopped; err != nil {
		t.Errorf("serve: %v", err)
	}
}

func startServe(t *testing.T, wait time.Duration, handler http.HandlerFunc) (base string, stop func(), stopped <-chan error) {
	t.Helper()
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	ctx, cancel := context.WithCancel(context.Background())
	t.Cleanup(cancel)
	done := make(chan error, 1)
	go func() { done <- serve(ctx, ln, handler, wait) }()
	return "http://" + ln.Addr().String(), cancel, done
}
