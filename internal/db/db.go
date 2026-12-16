package db

import (
	"database/sql"
	"database/sql/driver"
	"embed"
	"fmt"

	"github.com/pressly/goose/v3"
	sqlite "modernc.org/sqlite"

	"github.com/jpcranford/sonneck/internal/fuzzy"
	"github.com/jpcranford/sonneck/internal/numwords"
	"github.com/jpcranford/sonneck/internal/searchfold"
	"github.com/jpcranford/sonneck/internal/yearparse"
)

//go:embed migrations/*.sql
var migrationsFS embed.FS

// init registers fuzzymatch (fuzzy.Matches) as a real SQLite scalar function, callable from
// any query issued through this package's "sqlite" driver — the
// pieces-search fuzzy-matching tier (CLAUDE.md > Search, internal/
// handlers/search.go) calls it as a plain WHERE/ORDER BY predicate against
// pieces_fts's own columns, no different from any built-in SQL function.
// modernc.org/sqlite's own doc comment on RegisterScalarFunction: "The new
// function will be available to all new connections opened after
// executing RegisterFunction" — hence an init() here, guaranteed by Go to
// run before any package's call to Open (or a direct sql.Open("sqlite",
// ...)) can possibly execute. Registered once for the whole process, not
// per-connection: this app opens exactly one connection anyway (CLAUDE.md
// > Concurrency), but even if that changes, a global scalar function
// registration is the correct behavior, not an accident of it.
//
// Deterministic: Matches has no side effects and always returns
// the same output for the same input — the semantically correct
// registration, independent of whether it measurably changes query
// planning (confirmed no meaningful difference either way before
// choosing this one, not assumed).
// leading_year is registered the same way, for the same underlying reason
// (SQLite has no regex support to lean on instead): yearWritten/
// yearPublished are free-text TEXT columns ("ca. 1708-1711" is real,
// expected data, design doc §3), so a year-based ORDER BY needs to extract
// the actual number rather than assume the column is already a bare one —
// see internal/yearparse's own doc comment for the extraction rule itself
// (first run of digits anywhere in the string) and CLAUDE.md > Book-level
// soft inheritance for where its two SQL call sites are.
// search_fold is internal/searchfold's Fold (accents, case, curly quotes,
// "&"), for the People and Books libraries' searches, which compare plain
// text rather than going through FTS5; search_forms is the same for a
// title, with its numbers in every spelling first (numwords.Forms, as
// piece search indexes a title).
func init() {
	sqlite.RegisterDeterministicScalarFunction("search_forms", 1,
		func(ctx *sqlite.FunctionContext, args []driver.Value) (driver.Value, error) {
			text, _ := args[0].(string)
			return searchfold.Fold(numwords.Forms(text)), nil
		},
	)
	sqlite.RegisterDeterministicScalarFunction("search_fold", 1,
		func(ctx *sqlite.FunctionContext, args []driver.Value) (driver.Value, error) {
			text, _ := args[0].(string)
			return searchfold.Fold(text), nil
		},
	)
	sqlite.RegisterDeterministicScalarFunction("fuzzymatch", 2,
		func(ctx *sqlite.FunctionContext, args []driver.Value) (driver.Value, error) {
			text, _ := args[0].(string)
			query, _ := args[1].(string)
			if fuzzy.Matches(text, query) {
				return int64(1), nil
			}
			return int64(0), nil
		},
	)
	sqlite.RegisterDeterministicScalarFunction("leading_year", 1,
		func(ctx *sqlite.FunctionContext, args []driver.Value) (driver.Value, error) {
			text, _ := args[0].(string)
			year, ok := yearparse.LeadingYear(text)
			if !ok {
				return nil, nil
			}
			return int64(year), nil
		},
	)
}

// Open opens the SQLite database at path, applies WAL mode and foreign key enforcement (CLAUDE.md > Concurrency), and runs any pending goose migrations. v1 is single-user/single-session, so a single connection is intentional here — it also sidesteps SQLITE_BUSY entirely rather than relying on retries across a pool.
func Open(path string) (*sql.DB, error) {
	dsn := fmt.Sprintf(
		"file:%s?_pragma=busy_timeout(5000)&_pragma=foreign_keys(1)&_pragma=journal_mode(WAL)",
		path,
	)

	conn, err := sql.Open("sqlite", dsn)
	if err != nil {
		return nil, fmt.Errorf("opening database: %w", err)
	}
	conn.SetMaxOpenConns(1)

	if err := conn.Ping(); err != nil {
		return nil, fmt.Errorf("connecting to database: %w", err)
	}

	goose.SetBaseFS(migrationsFS)
	if err := goose.SetDialect("sqlite3"); err != nil {
		return nil, fmt.Errorf("setting goose dialect: %w", err)
	}
	if err := goose.Up(conn, "migrations"); err != nil {
		return nil, fmt.Errorf("running migrations: %w", err)
	}

	return conn, nil
}
