package handlers_test

import (
	"bytes"
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"log/slog"
	"net/http"
	"strings"
	"sync"
	"testing"

	"github.com/jpcranford/sonneck/internal/config"
	"github.com/jpcranford/sonneck/internal/handlers"
	"github.com/jpcranford/sonneck/internal/models"
	"github.com/jpcranford/sonneck/internal/repo"
)

// logCapture collects a server's log lines, so a test can read what an
// action logged. Safe for the server's background work to write to.
type logCapture struct {
	mu  sync.Mutex
	buf bytes.Buffer
}

func (l *logCapture) Write(p []byte) (int, error) {
	l.mu.Lock()
	defer l.mu.Unlock()
	return l.buf.Write(p)
}

// takeDeletes returns every "… deleted" line logged since the last call.
func (l *logCapture) takeDeletes(t *testing.T) []map[string]any {
	t.Helper()
	l.mu.Lock()
	defer l.mu.Unlock()
	var out []map[string]any
	for _, line := range strings.Split(strings.TrimSpace(l.buf.String()), "\n") {
		if line == "" {
			continue
		}
		var entry map[string]any
		if err := json.Unmarshal([]byte(line), &entry); err != nil {
			t.Fatalf("log line %q isn't JSON: %v", line, err)
		}
		if msg, _ := entry["msg"].(string); strings.HasSuffix(msg, " deleted") {
			out = append(out, entry)
		}
	}
	l.buf.Reset()
	return out
}

func serverWithLog(t *testing.T, conn *sql.DB, authMethod string) (http.Handler, *logCapture) {
	t.Helper()
	cfg := &config.Config{AuthMethod: authMethod, DataDir: t.TempDir(), LogLevelVar: &slog.LevelVar{}}
	cfg.SetCopyrightRegion("en-US")
	cfg.SetBackupCron("0 3 * * *")
	cfg.SetBackupRetentionDays(30)
	logs := &logCapture{}
	logger := slog.New(slog.NewJSONHandler(logs, nil))
	return handlers.New(conn, cfg, logger, mustFS(t), nil, "", "", "", "docker", nil, nil), logs
}

// Every deleted record is logged once, at INFO, with its id and name, and
// what it was merged into; a delete that does nothing or is refused logs
// nothing.
func TestDeletesAreLogged(t *testing.T) {
	_, conn := newTestServerWithDB(t)
	h, logs := serverWithLog(t, conn, "none")
	create := func(url, name string) int64 {
		t.Helper()
		rec := doJSON(t, h, http.MethodPost, url, map[string]any{"name": name})
		var got struct {
			Data struct {
				ID int64 `json:"id"`
			} `json:"data"`
		}
		if err := json.Unmarshal(rec.Body.Bytes(), &got); err != nil || rec.Code >= 300 || got.Data.ID == 0 {
			t.Fatalf("creating %q at %s: status %d, body %s", name, url, rec.Code, rec.Body)
		}
		return got.Data.ID
	}
	const missing = 987654

	for _, c := range []struct {
		url, msg, idKey string
		merges, private bool
	}{
		{"/api/admin/sheet-types", "sheet type deleted", "sheetTypeId", true, false},
		{"/api/admin/instruments", "instrument deleted", "instrumentId", true, false},
		{"/api/tags", "tag deleted", "tagId", true, true},
		{"/api/practice-statuses", "practice status deleted", "practiceStatusId", true, true},
		{"/api/setlists", "setlist deleted", "setlistId", false, true},
		{"/api/binders", "binder deleted", "binderId", false, true},
		{"/api/people", "person deleted", "personId", false, false},
	} {
		t.Run(c.msg, func(t *testing.T) {
			check := func(id int64, name string, mergedInto any) {
				t.Helper()
				got := logs.takeDeletes(t)
				if len(got) != 1 {
					t.Fatalf("logged %d deletions, want 1: %v", len(got), got)
				}
				want := map[string]any{"level": "INFO", "msg": c.msg, c.idKey: float64(id), "name": name, "mergedIntoId": mergedInto}
				if c.private {
					want["userId"] = float64(1)
				}
				for k, v := range want {
					if got[0][k] != v {
						t.Errorf("%s = %v, want %v (line %v)", k, got[0][k], v, got[0])
					}
				}
			}

			id := create(c.url, "Doomed")
			logs.takeDeletes(t)
			if rec := doJSON(t, h, http.MethodDelete, fmt.Sprintf("%s/%d", c.url, id), nil); rec.Code != http.StatusOK {
				t.Fatalf("delete: status %d, body %s", rec.Code, rec.Body)
			}
			check(id, "Doomed", nil)

			doJSON(t, h, http.MethodDelete, fmt.Sprintf("%s/%d", c.url, missing), nil)
			if got := logs.takeDeletes(t); len(got) != 0 {
				t.Errorf("deleting an id that doesn't exist logged %v", got)
			}

			if c.merges {
				from, into := create(c.url, "Old name"), create(c.url, "New name")
				if rec := doJSON(t, h, http.MethodDelete, fmt.Sprintf("%s/%d", c.url, from), map[string]any{"mergeIntoId": into}); rec.Code != http.StatusOK {
					t.Fatalf("merge: status %d, body %s", rec.Code, rec.Body)
				}
				check(from, "Old name", float64(into))
			}
		})
	}
}

func TestAccountDeletesAreLogged(t *testing.T) {
	_, conn := newTestServerWithDB(t)
	ctx := context.Background()
	if err := repo.CompleteFirstLaunch(ctx, conn, "none", nil); err != nil {
		t.Fatalf("CompleteFirstLaunch: %v", err)
	}
	account := func(sub, name string, perms ...string) int64 {
		t.Helper()
		u, err := repo.ClaimOrProvisionOIDCUser(ctx, conn, sub, name, nil, perms, true)
		if err != nil {
			t.Fatalf("adding %s: %v", name, err)
		}
		return u.ID
	}
	account("sub-1", "Original", models.PermissionAdmin)
	sam := account("sub-2", "Sam", models.PermissionRead)

	h, logs := serverWithLog(t, conn, "none")
	if rec := doJSON(t, h, http.MethodDelete, "/api/admin/users/1", nil); rec.Code == http.StatusOK {
		t.Fatal("deleting the last admin succeeded")
	}
	if got := logs.takeDeletes(t); len(got) != 0 {
		t.Errorf("a refused delete logged %v", got)
	}
	if rec := doJSON(t, h, http.MethodDelete, fmt.Sprintf("/api/admin/users/%d", sam), nil); rec.Code != http.StatusOK {
		t.Fatalf("delete account: status %d, body %s", rec.Code, rec.Body)
	}
	got := logs.takeDeletes(t)
	if len(got) != 1 || got[0]["msg"] != "account deleted" || got[0]["userId"] != float64(sam) ||
		got[0]["displayName"] != "Sam" || got[0]["deletedByUserId"] != float64(1) {
		t.Errorf("deleting Sam logged %v", got)
	}

	// Leaving single sign-on keeps one account; the log names every other.
	alex := account("sub-3", "Alex", models.PermissionRead, models.PermissionAdmin)
	account("sub-4", "Kim", models.PermissionRead)
	if err := repo.SetLastActiveAuthMethod(ctx, conn, "oidc"); err != nil {
		t.Fatalf("SetLastActiveAuthMethod: %v", err)
	}
	h, logs = serverWithLog(t, conn, "none")
	if rec := doJSON(t, h, http.MethodPost, "/api/auth-change/complete", map[string]any{"keepUserId": 555}); rec.Code == http.StatusOK {
		t.Fatal("keeping an account that doesn't exist succeeded")
	}
	if got := logs.takeDeletes(t); len(got) != 0 {
		t.Errorf("a refused sign-in change logged %v", got)
	}
	if rec := doJSON(t, h, http.MethodPost, "/api/auth-change/complete", map[string]any{"keepUserId": alex}); rec.Code != http.StatusOK {
		t.Fatalf("sign-in change: status %d, body %s", rec.Code, rec.Body)
	}
	names := map[any]bool{}
	for _, line := range logs.takeDeletes(t) {
		if line["msg"] != "account deleted" || line["reason"] != "sign-in method changed" || line["keptDisplayName"] != "Alex" {
			t.Errorf("unexpected line %v", line)
		}
		names[line["displayName"]] = true
	}
	if len(names) != 2 || !names["Original"] || !names["Kim"] {
		t.Errorf("logged accounts %v, want Original and Kim", names)
	}
}
