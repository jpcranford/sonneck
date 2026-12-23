package handlers_test

import (
	"context"
	"database/sql"
	"log/slog"
	"net/http"
	"os"
	"testing"

	"github.com/jpcranford/sonneck/internal/config"
	"github.com/jpcranford/sonneck/internal/handlers"
	"github.com/jpcranford/sonneck/internal/models"
	"github.com/jpcranford/sonneck/internal/repo"
)

// serverWithAuthMethod builds a real handler against an already-open DB
// with a specific cfg.AuthMethod — representing "the same install,
// restarted with a changed AUTH_METHOD env var," exactly the scenario the
// Auth Change flow exists to detect. Mirrors newTestServerWithDataDir's own
// setup shape (handlers_test.go).
func serverWithAuthMethod(t *testing.T, conn *sql.DB, authMethod string) http.Handler {
	t.Helper()
	cfg := &config.Config{AuthMethod: authMethod, LogLevelVar: &slog.LevelVar{}}
	cfg.SetCopyrightRegion("en-US")
	cfg.SetBackupCron("0 3 * * *")
	cfg.SetBackupRetentionDays(30)
	logger := slog.New(slog.NewTextHandler(os.Stderr, &slog.HandlerOptions{Level: slog.LevelError}))
	frontend := mustFS(t)
	return handlers.New(conn, cfg, logger, frontend, nil, "", "", "", "docker", nil, nil)
}

func TestAuthChangeEndpoints_409WhenNothingPending(t *testing.T) {
	h := newTestServer(t)

	rec := doJSON(t, h, http.MethodGet, "/api/auth-change/candidates", nil)
	if rec.Code != http.StatusConflict {
		t.Errorf("GET candidates: status = %d, want 409", rec.Code)
	}
	rec = doJSON(t, h, http.MethodPost, "/api/auth-change/complete", nil)
	if rec.Code != http.StatusConflict {
		t.Errorf("POST complete: status = %d, want 409", rec.Code)
	}
}

func TestGetConfig_ReportsAuthChangePendingOnMismatch(t *testing.T) {
	_, conn := newTestServerWithDB(t)
	ctx := context.Background()
	if err := repo.CompleteFirstLaunch(ctx, conn, "none", nil); err != nil {
		t.Fatalf("CompleteFirstLaunch: %v", err)
	}

	// "Restart" the same install with AUTH_METHOD=singlepass now set.
	restarted := serverWithAuthMethod(t, conn, "singlepass")

	rec := doJSON(t, restarted, http.MethodGet, "/api/config", nil)
	var cfg struct {
		AuthChangePending *struct {
			From          string `json:"from"`
			To            string `json:"to"`
			NeedsPassword bool   `json:"needsPassword"`
			MultiAccount  bool   `json:"multiAccount"`
		} `json:"authChangePending"`
	}
	decodeData(t, rec, &cfg)
	if cfg.AuthChangePending == nil {
		t.Fatal("authChangePending = nil, want a pending none→singlepass transition")
	}
	if cfg.AuthChangePending.From != "none" || cfg.AuthChangePending.To != "singlepass" {
		t.Errorf("authChangePending = %+v, want {from: none, to: singlepass}", cfg.AuthChangePending)
	}
	if !cfg.AuthChangePending.NeedsPassword {
		t.Error("NeedsPassword should be true — id=1 has never had a password set")
	}
	if cfg.AuthChangePending.MultiAccount {
		t.Error("MultiAccount should be false — only the one seeded account exists")
	}
}

func TestAuthChangeComplete_ToSinglepass_RequiresPasswordThenLogsIn(t *testing.T) {
	_, conn := newTestServerWithDB(t)
	ctx := context.Background()
	if err := repo.CompleteFirstLaunch(ctx, conn, "none", nil); err != nil {
		t.Fatalf("CompleteFirstLaunch: %v", err)
	}
	restarted := serverWithAuthMethod(t, conn, "singlepass")

	// No password: rejected.
	rec := doJSON(t, restarted, http.MethodPost, "/api/auth-change/complete", nil)
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("no password: status = %d, want 400, body %s", rec.Code, rec.Body.String())
	}

	// A real password: succeeds, and last_active_auth_method catches up —
	// re-checking GET /api/config on a fresh handler against the same DB
	// (the "next restart, nothing changed" case) should now show no
	// pending transition.
	rec = doJSON(t, restarted, http.MethodPost, "/api/auth-change/complete", map[string]string{"password": "correcthorse"})
	if rec.Code != http.StatusOK {
		t.Fatalf("with password: status = %d, want 200, body %s", rec.Code, rec.Body.String())
	}

	again := serverWithAuthMethod(t, conn, "singlepass")
	rec = doJSON(t, again, http.MethodGet, "/api/config", nil)
	var cfg struct {
		AuthChangePending *struct{} `json:"authChangePending"`
	}
	decodeData(t, rec, &cfg)
	if cfg.AuthChangePending != nil {
		t.Error("authChangePending should be nil once last_active_auth_method has caught up")
	}

	// The password set during the flow actually works.
	rec = doJSON(t, again, http.MethodPost, "/api/auth/login", map[string]string{"password": "correcthorse"})
	if rec.Code != http.StatusOK {
		t.Errorf("login with the password just set: status = %d, want 200, body %s", rec.Code, rec.Body.String())
	}
}

func TestAuthChangeComplete_SinglepassToNone_NoPasswordNeeded(t *testing.T) {
	_, conn := newTestServerWithDB(t)
	ctx := context.Background()
	hash := "$2a$10$2b2cU8CPhOTaGrs1HRQuAueS7JTT5ZHsHSzYiFPm1leZck7Mc8T4W" // bcrypt("password"), reused from oidc-verify's own Dex fixture
	if err := repo.CompleteFirstLaunch(ctx, conn, "singlepass", &hash); err != nil {
		t.Fatalf("CompleteFirstLaunch: %v", err)
	}
	restarted := serverWithAuthMethod(t, conn, "none")

	rec := doJSON(t, restarted, http.MethodPost, "/api/auth-change/complete", nil)
	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200, body %s", rec.Code, rec.Body.String())
	}
}

func TestAuthChangeCandidates_AvailableForAnyOIDCDowngrade(t *testing.T) {
	_, conn := newTestServerWithDB(t)
	ctx := context.Background()
	if err := repo.CompleteFirstLaunch(ctx, conn, "none", nil); err != nil {
		t.Fatalf("CompleteFirstLaunch: %v", err)
	}
	if err := repo.SetLastActiveAuthMethod(ctx, conn, "oidc"); err != nil {
		t.Fatalf("SetLastActiveAuthMethod: %v", err)
	}
	// Simulates having actually run under oidc with only the one seeded
	// account — target isn't oidc (so not an upgrade), and only one
	// account exists, so there's nothing to *choose* between, but the
	// endpoint still succeeds: AuthChangeFlow.tsx's no-deletion
	// confirm-delete variant needs this account's real display name for
	// its own copy even when there's no destructive choice to make.
	restarted := serverWithAuthMethod(t, conn, "none")
	rec := doJSON(t, restarted, http.MethodGet, "/api/auth-change/candidates", nil)
	if rec.Code != http.StatusOK {
		t.Fatalf("single-account downgrade: status = %d, want 200, body %s", rec.Code, rec.Body.String())
	}
	var singleCandidate []struct {
		ID          int64  `json:"id"`
		DisplayName string `json:"displayName"`
		IsAdmin     bool   `json:"isAdmin"`
	}
	decodeData(t, rec, &singleCandidate)
	if len(singleCandidate) != 1 || singleCandidate[0].DisplayName != "Admin" || !singleCandidate[0].IsAdmin {
		t.Errorf("single-account downgrade: candidates = %+v, want exactly the seeded id=1 Admin account", singleCandidate)
	}

	// id=1 has to be claimed first — ClaimOrProvisionOIDCUser's own "first
	// login claims the still-unclaimed id=1" rule means the very next call
	// below would otherwise claim id=1 as "Alex" instead of provisioning a
	// genuinely new row.
	if _, err := repo.ClaimOrProvisionOIDCUser(ctx, conn, "sub-1", "Original", nil,
		[]string{models.PermissionAdmin}, true); err != nil {
		t.Fatalf("claiming id=1: %v", err)
	}
	// A second admin account changes that.
	if _, err := repo.ClaimOrProvisionOIDCUser(ctx, conn, "sub-2", "Alex", nil,
		[]string{models.PermissionRead, models.PermissionAdmin}, true); err != nil {
		t.Fatalf("provisioning second admin: %v", err)
	}
	// A non-admin third account — the whole point of this test's own fix:
	// this endpoint's response must include every account, not just the
	// admin-eligible survivors, since confirm-delete needs to report
	// *everyone* who's actually about to be deleted
	// (repo.ApplyAuthChangeDowngrade has no admin-only carve-out).
	if _, err := repo.ClaimOrProvisionOIDCUser(ctx, conn, "sub-3", "Sam", nil,
		[]string{models.PermissionRead}, true); err != nil {
		t.Fatalf("provisioning non-admin: %v", err)
	}
	rec = doJSON(t, restarted, http.MethodGet, "/api/auth-change/candidates", nil)
	if rec.Code != http.StatusOK {
		t.Fatalf("multi-account downgrade: status = %d, want 200, body %s", rec.Code, rec.Body.String())
	}
	var candidates []struct {
		ID          int64  `json:"id"`
		DisplayName string `json:"displayName"`
		IsAdmin     bool   `json:"isAdmin"`
	}
	decodeData(t, rec, &candidates)
	if len(candidates) != 3 {
		t.Fatalf("candidates = %+v, want all 3 accounts (id=1, Alex, Sam), not just admins", candidates)
	}
	byName := map[string]bool{}
	for _, u := range candidates {
		byName[u.DisplayName] = u.IsAdmin
	}
	if isAdmin, ok := byName["Original"]; !ok || !isAdmin {
		t.Errorf("candidates = %+v, want Original present with isAdmin true", candidates)
	}
	if isAdmin, ok := byName["Alex"]; !ok || !isAdmin {
		t.Errorf("candidates = %+v, want Alex present with isAdmin true", candidates)
	}
	if isAdmin, ok := byName["Sam"]; !ok || isAdmin {
		t.Errorf("candidates = %+v, want Sam present with isAdmin false", candidates)
	}
}

func TestAuthChangeComplete_MultiAccountDowngrade_ValidatesAndCollapses(t *testing.T) {
	_, conn := newTestServerWithDB(t)
	ctx := context.Background()
	if err := repo.CompleteFirstLaunch(ctx, conn, "none", nil); err != nil {
		t.Fatalf("CompleteFirstLaunch: %v", err)
	}
	if err := repo.SetLastActiveAuthMethod(ctx, conn, "oidc"); err != nil {
		t.Fatalf("SetLastActiveAuthMethod: %v", err)
	}
	// Claim id=1 first (see the sibling candidates test's own comment for
	// why) so Alex/Sam below genuinely land on new ids — the point of this
	// test is exercising ApplyAuthChangeDowngrade's keepUserID != 1
	// branch, which claiming id=1 as "Alex" directly would silently skip.
	if _, err := repo.ClaimOrProvisionOIDCUser(ctx, conn, "sub-1", "Original", nil,
		[]string{models.PermissionAdmin}, true); err != nil {
		t.Fatalf("claiming id=1: %v", err)
	}
	if _, err := repo.ClaimOrProvisionOIDCUser(ctx, conn, "sub-2", "Alex", nil,
		[]string{models.PermissionRead, models.PermissionAdmin}, true); err != nil {
		t.Fatalf("provisioning second admin: %v", err)
	}
	if _, err := repo.ClaimOrProvisionOIDCUser(ctx, conn, "sub-3", "Sam", nil,
		[]string{models.PermissionRead}, true); err != nil {
		t.Fatalf("provisioning non-admin: %v", err)
	}
	restarted := serverWithAuthMethod(t, conn, "singlepass")

	// A setlist each for id=1 ("Original") and Alex, Alex's with an entry:
	// the survivor's setlists must move onto id=1, entries and all, and
	// id=1's own are replaced like its other data.
	if _, err := conn.ExecContext(ctx, `INSERT INTO setlists (owner_user_id, name) VALUES (1, 'Original set')`); err != nil {
		t.Fatalf("seeding id=1's setlist: %v", err)
	}
	if _, err := conn.ExecContext(ctx, `
		INSERT INTO setlists (owner_user_id, name)
		SELECT id, 'Alex set' FROM users WHERE display_name = 'Alex'`); err != nil {
		t.Fatalf("seeding Alex's setlist: %v", err)
	}
	if _, err := conn.ExecContext(ctx, `
		INSERT INTO setlist_entries (setlist_id, sort_order, custom_name)
		SELECT id, 0, 'Welcome' FROM setlists WHERE name = 'Alex set'`); err != nil {
		t.Fatalf("seeding Alex's setlist entry: %v", err)
	}

	// Practice History moves too: Alex's practiced day and target replace
	// id=1's.
	for _, stmt := range []string{
		`INSERT INTO practice_days (user_id, day) VALUES (1, '2026-12-01')`,
		`INSERT INTO practice_days (user_id, day) SELECT id, '2026-12-02' FROM users WHERE display_name = 'Alex'`,
		`INSERT INTO practice_target_changes (user_id, day, target_days) VALUES (1, '2026-12-01', 2)`,
		`INSERT INTO practice_target_changes (user_id, day, target_days)
			SELECT id, '2026-12-02', 6 FROM users WHERE display_name = 'Alex'`,
	} {
		if _, err := conn.ExecContext(ctx, stmt); err != nil {
			t.Fatalf("seeding practice history: %v", err)
		}
	}

	// Missing keepUserId: rejected.
	rec := doJSON(t, restarted, http.MethodPost, "/api/auth-change/complete", map[string]string{"password": "correcthorse"})
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("missing keepUserId: status = %d, want 400", rec.Code)
	}

	// A non-admin keepUserId (Sam): rejected. Both ids come from the flow's
	// own public candidates endpoint (/api/admin/users is permission-gated
	// and unreachable pre-session here, same as every other admin route) —
	// Sam is a real account, present in this response same as the admins
	// (this endpoint returns everyone, not just admin-eligible survivors),
	// just flagged isAdmin: false, which is exactly what exercises the
	// "valid account, wrong permission" 400 path below rather than the "no
	// such account" one.
	candidatesRec := doJSON(t, restarted, http.MethodGet, "/api/auth-change/candidates", nil)
	var candidates []struct {
		ID          int64  `json:"id"`
		DisplayName string `json:"displayName"`
		IsAdmin     bool   `json:"isAdmin"`
	}
	decodeData(t, candidatesRec, &candidates)
	var samID, alexID int64
	for _, u := range candidates {
		if u.DisplayName == "Alex" {
			alexID = u.ID
		}
		if u.DisplayName == "Sam" {
			samID = u.ID
			if u.IsAdmin {
				t.Errorf("Sam should not be reported as admin: %+v", u)
			}
		}
	}
	if samID == 0 || alexID == 0 {
		t.Fatalf("candidates = %+v, want both Sam and Alex present", candidates)
	}
	rec = doJSON(t, restarted, http.MethodPost, "/api/auth-change/complete",
		map[string]any{"password": "correcthorse", "keepUserId": samID})
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("non-admin keepUserId: status = %d, want 400", rec.Code)
	}

	// Alex (a real admin) as the survivor: succeeds, collapses to one
	// account, and the new password works.
	rec = doJSON(t, restarted, http.MethodPost, "/api/auth-change/complete",
		map[string]any{"password": "correcthorse", "keepUserId": alexID})
	if rec.Code != http.StatusOK {
		t.Fatalf("valid downgrade: status = %d, want 200, body %s", rec.Code, rec.Body.String())
	}

	remaining, err := repo.ListUsers(ctx, conn)
	if err != nil {
		t.Fatalf("ListUsers: %v", err)
	}
	if len(remaining) != 1 || remaining[0].ID != 1 || remaining[0].DisplayName != "Alex" {
		t.Fatalf("remaining users = %+v, want exactly [id=1 Alex]", remaining)
	}

	// Both id=1 (migration 00025's own seed) and Alex (repo.SeedNewUserData,
	// same 5 default names) carried their own identically-named
	// practice_statuses before this — exactly 5 surviving under id=1
	// confirms ApplyAuthChangeDowngrade replaced id=1's own rows rather
	// than colliding with Alex's on the UNIQUE(owner_user_id, name)
	// constraint.
	var practiceStatusCount int
	if err := conn.QueryRowContext(ctx, `SELECT COUNT(*) FROM practice_statuses WHERE owner_user_id = 1`).Scan(&practiceStatusCount); err != nil {
		t.Fatalf("counting practice_statuses: %v", err)
	}
	if practiceStatusCount != 5 {
		t.Errorf("practice_statuses owned by id=1 = %d, want exactly 5", practiceStatusCount)
	}

	var setlistNames []string
	rows, err := conn.QueryContext(ctx, `SELECT name FROM setlists WHERE owner_user_id = 1 ORDER BY name`)
	if err != nil {
		t.Fatalf("listing setlists: %v", err)
	}
	for rows.Next() {
		var name string
		if err := rows.Scan(&name); err != nil {
			t.Fatal(err)
		}
		setlistNames = append(setlistNames, name)
	}
	rows.Close()
	if len(setlistNames) != 1 || setlistNames[0] != "Alex set" {
		t.Errorf("setlists owned by id=1 = %v, want exactly [Alex set]", setlistNames)
	}

	var history string
	if err := conn.QueryRowContext(ctx, `
		SELECT (SELECT group_concat(user_id || ':' || day) FROM practice_days) || ' ' ||
			(SELECT group_concat(user_id || ':' || target_days) FROM practice_target_changes)`).Scan(&history); err != nil {
		t.Fatalf("reading practice history: %v", err)
	}
	if history != "1:2026-12-02 1:6" {
		t.Errorf("practice history = %q, want Alex's alone under id=1", history)
	}
	var entryCount int
	if err := conn.QueryRowContext(ctx, `
		SELECT COUNT(*) FROM setlist_entries e JOIN setlists s ON s.id = e.setlist_id
		WHERE s.owner_user_id = 1`).Scan(&entryCount); err != nil {
		t.Fatalf("counting setlist entries: %v", err)
	}
	if entryCount != 1 {
		t.Errorf("entries in id=1's setlists = %d, want 1 (Alex's entry kept)", entryCount)
	}

	loginRec := doJSON(t, restarted, http.MethodPost, "/api/auth/login", map[string]string{"password": "correcthorse"})
	if loginRec.Code != http.StatusOK {
		t.Errorf("login with the password set during downgrade: status = %d, want 200", loginRec.Code)
	}
}

// TestAuthChangeComplete_SubmittedPasswordOverridesStaleLeftoverHash is a
// regression test for a real bug caught during live verification (not
// found by any of the tests above): id=1 can carry a genuinely stale
// password_hash left over from a much earlier singlepass stint — nothing
// clears it when later claimed via OIDC, since ClaimOrProvisionOIDCUser
// never touches that column, and ApplyAuthChangeDowngrade's own
// keepUserID==1 branch doesn't either. The first version of this handler
// only used a submitted password when id=1 had none yet, so a fresh
// password typed into this exact flow was silently discarded in favor of
// the old, forgotten one — confirmed live (typed "newsharedpass", only
// the leftover original password actually worked afterward). A submitted
// password must always win.
func TestAuthChangeComplete_SubmittedPasswordOverridesStaleLeftoverHash(t *testing.T) {
	_, conn := newTestServerWithDB(t)
	ctx := context.Background()
	staleHash := "$2a$10$2b2cU8CPhOTaGrs1HRQuAueS7JTT5ZHsHSzYiFPm1leZck7Mc8T4W" // bcrypt("password")
	if err := repo.CompleteFirstLaunch(ctx, conn, "singlepass", &staleHash); err != nil {
		t.Fatalf("CompleteFirstLaunch: %v", err)
	}
	// Claiming id=1 via OIDC never touches password_hash — it survives,
	// dormant, exactly like a real singlepass->oidc upgrade would leave it.
	if _, err := repo.ClaimOrProvisionOIDCUser(ctx, conn, "sub-1", "Jamie", nil, []string{models.PermissionAdmin}, true); err != nil {
		t.Fatalf("claiming id=1 via oidc: %v", err)
	}
	if err := repo.SetLastActiveAuthMethod(ctx, conn, "oidc"); err != nil {
		t.Fatalf("SetLastActiveAuthMethod: %v", err)
	}
	restarted := serverWithAuthMethod(t, conn, "singlepass")

	rec := doJSON(t, restarted, http.MethodPost, "/api/auth-change/complete", map[string]string{"password": "newsharedpass"})
	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200, body %s", rec.Code, rec.Body.String())
	}

	oldRec := doJSON(t, restarted, http.MethodPost, "/api/auth/login", map[string]string{"password": "password"})
	if oldRec.Code == http.StatusOK {
		t.Error("the stale leftover password should no longer work")
	}
	newRec := doJSON(t, restarted, http.MethodPost, "/api/auth/login", map[string]string{"password": "newsharedpass"})
	if newRec.Code != http.StatusOK {
		t.Errorf("login with the freshly-submitted password: status = %d, want 200, body %s", newRec.Code, newRec.Body.String())
	}
}
