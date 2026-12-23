package repo

import (
	"context"
)

// Practice History (migration 00050): the days a user practiced, kept apart
// from the pieces so deleting a piece never takes a day away, and the weekly
// target as it was set over time.

// PracticeDay is one practiced day and the pieces practiced on it that are
// still in the library; none when they've all been deleted.
type PracticeDay struct {
	Day      string  `json:"day"`
	PieceIDs []int64 `json:"pieceIds"`
}

// ListPracticeDays returns every day userID practiced through `through`,
// oldest first, each with its pieces in id order.
func ListPracticeDays(ctx context.Context, q Queryer, userID int64, through string) ([]PracticeDay, error) {
	rows, err := q.QueryContext(ctx, `
		SELECT d.day, pd.piece_id FROM practice_days d
		LEFT JOIN piece_practice_days pd
			ON pd.user_id = d.user_id AND pd.day = d.day AND pd.practiced = 1
		WHERE d.user_id = ? AND d.day <= ?
		ORDER BY d.day, pd.piece_id`, userID, through)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	days := []PracticeDay{}
	for rows.Next() {
		var day string
		var pieceID *int64
		if err := rows.Scan(&day, &pieceID); err != nil {
			return nil, err
		}
		if len(days) == 0 || days[len(days)-1].Day != day {
			days = append(days, PracticeDay{Day: day, PieceIDs: []int64{}})
		}
		if pieceID != nil {
			d := &days[len(days)-1]
			d.PieceIDs = append(d.PieceIDs, *pieceID)
		}
	}
	return days, rows.Err()
}

// syncPracticeDay brings userID's practiced day in line after one of its
// pieces was marked or unmarked: practiced while any piece is, and still
// practiced with none left when a piece practiced that day was deleted.
func syncPracticeDay(ctx context.Context, q Queryer, userID int64, day string) error {
	if _, err := q.ExecContext(ctx, `
		INSERT INTO practice_days (user_id, day)
		SELECT DISTINCT user_id, day FROM piece_practice_days
		WHERE user_id = ? AND day = ? AND practiced = 1
		ON CONFLICT (user_id, day) DO NOTHING`, userID, day); err != nil {
		return err
	}
	_, err := q.ExecContext(ctx, `
		DELETE FROM practice_days
		WHERE user_id = ? AND day = ? AND piece_deleted = 0 AND NOT EXISTS (
			SELECT 1 FROM piece_practice_days pd
			WHERE pd.user_id = practice_days.user_id AND pd.day = practice_days.day AND pd.practiced = 1)`,
		userID, day)
	return err
}

// keepPracticeDays notes, for every user, that a piece practiced on these
// days is about to be deleted, so the days stay practiced without it.
func keepPracticeDays(ctx context.Context, q Queryer, pieceID int64) error {
	_, err := q.ExecContext(ctx, `
		UPDATE practice_days SET piece_deleted = 1
		WHERE EXISTS (
			SELECT 1 FROM piece_practice_days pd
			WHERE pd.piece_id = ? AND pd.practiced = 1
				AND pd.user_id = practice_days.user_id AND pd.day = practice_days.day)`, pieceID)
	return err
}

// FirstTargetDay dates the target that was set before the first change:
// earlier than any practiced day.
const FirstTargetDay = "0001-01-01"

// TargetChange is the weekly target from the week holding Day on.
type TargetChange struct {
	Day    string `json:"day"`
	Target int    `json:"target"`
}

// ListTargetChanges returns userID's weekly targets over time, oldest first,
// always at least one: with no change recorded, the current target for all
// time.
func ListTargetChanges(ctx context.Context, q Queryer, userID int64) ([]TargetChange, error) {
	rows, err := q.QueryContext(ctx,
		`SELECT day, target_days FROM practice_target_changes WHERE user_id = ? ORDER BY day`, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	changes := []TargetChange{}
	for rows.Next() {
		var c TargetChange
		if err := rows.Scan(&c.Day, &c.Target); err != nil {
			return nil, err
		}
		changes = append(changes, c)
	}
	if err := rows.Err(); err != nil || len(changes) > 0 {
		return changes, err
	}
	settings, err := GetUserSettings(ctx, q, userID)
	if err != nil {
		return nil, err
	}
	return []TargetChange{{Day: FirstTargetDay, Target: settings.PracticeTargetDays}}, nil
}

// RecordTargetChange stores that userID's weekly target went from old to
// target on day. The first change stores old too, for every week before it.
func RecordTargetChange(ctx context.Context, q Queryer, userID int64, day string, old, target int) error {
	if _, err := q.ExecContext(ctx, `
		INSERT INTO practice_target_changes (user_id, day, target_days)
		SELECT ?, ?, ? WHERE NOT EXISTS (SELECT 1 FROM practice_target_changes WHERE user_id = ?)`,
		userID, FirstTargetDay, old, userID); err != nil {
		return err
	}
	_, err := q.ExecContext(ctx, `
		INSERT INTO practice_target_changes (user_id, day, target_days) VALUES (?, ?, ?)
		ON CONFLICT (user_id, day) DO UPDATE SET target_days = excluded.target_days`, userID, day, target)
	return err
}

// PastGig is a setlist whose gig date has come, with its pieces.
type PastGig struct {
	SetlistID int64   `json:"setlistId"`
	Name      string  `json:"name"`
	Date      string  `json:"date"`
	PieceIDs  []int64 `json:"pieceIds"`
}

// ListPastGigs returns userID's setlists with a gig date through `through`,
// archived ones included, oldest first, each with its pieces (once each).
func ListPastGigs(ctx context.Context, q Queryer, userID int64, through string) ([]PastGig, error) {
	rows, err := q.QueryContext(ctx, `
		SELECT DISTINCT s.id, s.name, s.gig_date, se.piece_id FROM setlists s
		LEFT JOIN setlist_entries se ON se.setlist_id = s.id AND se.piece_id IS NOT NULL
		WHERE s.owner_user_id = ? AND s.gig_date IS NOT NULL AND s.gig_date <> '' AND s.gig_date <= ?
		ORDER BY s.gig_date, s.id, se.piece_id`, userID, through)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	gigs := []PastGig{}
	for rows.Next() {
		g := PastGig{PieceIDs: []int64{}}
		var pieceID *int64
		if err := rows.Scan(&g.SetlistID, &g.Name, &g.Date, &pieceID); err != nil {
			return nil, err
		}
		if len(gigs) == 0 || gigs[len(gigs)-1].SetlistID != g.SetlistID {
			gigs = append(gigs, g)
		}
		if pieceID != nil {
			last := &gigs[len(gigs)-1]
			last.PieceIDs = append(last.PieceIDs, *pieceID)
		}
	}
	return gigs, rows.Err()
}
