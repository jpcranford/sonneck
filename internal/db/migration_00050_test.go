package db

import (
	"database/sql"
	"fmt"
	"path/filepath"
	"reflect"
	"testing"

	"github.com/pressly/goose/v3"
)

// Migration 00050 copies every day practiced so far into practice_days: once
// per user and day however many pieces, never a day only unmarked, and the
// per-piece rows are left as they were.
func TestMigration00050CopiesPracticedDays(t *testing.T) {
	conn, err := sql.Open("sqlite", fmt.Sprintf("file:%s", filepath.Join(t.TempDir(), "test.sqlite")))
	if err != nil {
		t.Fatal(err)
	}
	defer conn.Close()
	conn.SetMaxOpenConns(1)

	goose.SetBaseFS(migrationsFS)
	if err := goose.SetDialect("sqlite3"); err != nil {
		t.Fatal(err)
	}
	if err := goose.UpTo(conn, "migrations", 49); err != nil {
		t.Fatalf("migrating to v49: %v", err)
	}
	for _, stmt := range []string{
		`INSERT INTO users (id, display_name) VALUES (2, 'Second')`,
		`INSERT INTO pieces (id, title, file_path, file_hash) VALUES (1, 'a', 'a.pdf', 'ha'), (2, 'b', 'b.pdf', 'hb')`,
		`INSERT INTO piece_practice_days (user_id, piece_id, day, practiced) VALUES
			(1, 1, '2026-12-01', 1), (1, 2, '2026-12-01', 1),
			(1, 1, '2026-12-02', 0), (1, 2, '2026-12-02', 1),
			(1, 1, '2026-12-03', 0),
			(2, 1, '2026-12-01', 1)`,
	} {
		if _, err := conn.Exec(stmt); err != nil {
			t.Fatal(err)
		}
	}
	if err := goose.Up(conn, "migrations"); err != nil {
		t.Fatalf("migrating to latest: %v", err)
	}

	rows, err := conn.Query(`SELECT user_id || ' ' || day || ' ' || piece_deleted FROM practice_days ORDER BY user_id, day`)
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	var got []string
	for rows.Next() {
		var s string
		if err := rows.Scan(&s); err != nil {
			t.Fatal(err)
		}
		got = append(got, s)
	}
	if want := []string{"1 2026-12-01 0", "1 2026-12-02 0", "2 2026-12-01 0"}; !reflect.DeepEqual(got, want) {
		t.Errorf("practice_days = %v, want %v", got, want)
	}
	var kept int
	if err := conn.QueryRow(`SELECT COUNT(*) FROM piece_practice_days`).Scan(&kept); err != nil || kept != 6 {
		t.Errorf("piece_practice_days rows = %d (%v), want 6", kept, err)
	}
}
