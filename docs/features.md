# Features

Everything Sonneck does, in more detail than the [README](../README.md#features) has room for.

- [Build your library](#build-your-library): [uploading](#uploading), [metadata](#metadata), [books](#books-and-their-pieces), [people](#composers-and-arrangers), [public domain badge](#public-domain-badge)
- [Find anything](#find-anything): [search](#search), [filters](#filters-and-views), [binders](#binders)
- [Practice and perform](#practice-and-perform): [the Sheet Viewer](#the-sheet-viewer), [annotations](#annotations), [cleaning up pages](#cleaning-up-pages), [metronome](#metronome-clock-and-notes), [practice tracking](#practice-tracking)
- [Plan your sets](#plan-your-sets)
- [Yours to keep](#yours-to-keep)

## Build your library

### Uploading
- Upload a single piece, or a whole book as one PDF. You can drop a file onto any page of the app.
- **The book splitter** shows every page of a book. Tap the page each piece starts on, skip the ones you don't need, and name the pieces. Two pieces can share a page. If you stop halfway, your progress is waiting when you come back.
- Upload a file you already have and Sonneck opens the existing piece or book instead of making a copy.
- Found a better scan? **Replace file** swaps the PDF and keeps the piece's details, notes, and markings.

### Metadata
- Record keys (more than one, for a piece that modulates), instruments, sheet type, opus number, publisher, year, duration, a description, and your own tags.
- **IMSLP autofill.** Give a piece or book its IMSLP number, and Sonneck looks up the composer, opus number, year, and publisher. It only fills in blank fields, so it never overwrites what you've typed.
- **Citations.** Each piece has a ready-made citation to copy in one click. It only includes the fields you've filled in.
- Descriptions and practice notes support [Markdown](https://www.tomarkdown.org/guides/markdown-tutorial-for-beginners), plus shortcodes for music symbols, like `:mf:` for mezzo-forte or `:quarter:` (or `:crotchet:`) for a quarter note. The [music symbol list](music-emoji.md) has them all.

### Books and their pieces
- Set a book's composer, publisher, and year once, and every piece inside inherits them. You only fill in the pieces that are different.
- Change the book later and its pieces follow.
- Tags on a book count for its pieces too.
- A book doesn't need a file. You can add one you only own on paper, and give it a cover photo.

### Composers and arrangers
- Each person has their own page, with a portrait, a bio, birth and death years, and every piece and book they're credited on.
- Look someone up on Wikipedia to fill in their bio, dates, and portrait.
- A piece or book can credit several people, in the right order (think "Rodgers and Hart", or a hymn with a separate composer and arranger).

### Public domain badge
A small badge shows whether a piece is Public Domain, Likely Public Domain, Possibly Public Domain, Copyleft, or In Copyright. Sonneck works it out from the copyright year and the composer's death year where it can, or you can set it yourself when you know better. The README explains [how it's calculated, and its limits](../README.md#public-domain-badge).

## Find anything

### Search
- Results appear as you type, across titles, people, books, descriptions, and more.
- It forgives typos, accents, and spelling: "Dvorak" finds "Dvořák", "Old 100th" finds "Old Hundredth", and "&" finds "and".

### Filters and views
- Filter by key, instrument, sheet type, practice status, your tags, and more. Each one can include or exclude.
- Filter by length with a two-ended pages slider, for when you need something short.
- Filter books and people by how many pieces they have. People with only a piece or two stay out of the way until you search or filter.
- The number of matches updates as you go.
- Grid view fits the most pieces on screen. List view shows the most about each one.

### Binders
- **A manual binder** holds the pieces and books you add to it.
- **A smart binder** is a saved search, like "solo piano pieces I've learned" or "lead sheets in E♭". Matching pieces show up on their own, new uploads included. You can still add a piece it doesn't match, or hide one it does.
- Add a whole book, and pieces added to that book later come along.
- Pin up to five binders to the sidebar. Inside a binder you can search, filter, and sort just like in the library.

## Practice and perform

### The Sheet Viewer
Hit Play and the piece fills the screen.

- **Turn pages** with a tap, a swipe, the keyboard, or a page turner pedal (any that pairs like a keyboard). An accidental double press is ignored.
- **See more at once.** A big enough screen shows two or more pages, turning a spread at a time or sliding along one page at a time. You can keep pages that belong together on the same screen.
- **Play a whole list.** Run through your Practice List or a setlist without stopping. The next piece follows the last page.
- **The screen stays awake** while you play.

### Annotations
- Mark up the score with a pen (pressure-sensitive with a stylus), highlighter, text, and eraser, in six colors.
- Select marks with a lasso to move, recolor, duplicate, or delete them.
- Hide and show each color like a layer, so bowings and fingerings can share a page without getting in each other's way.
- Marks are saved to your account, so they're there on every device.
- Download a piece or a whole setlist with your marks included. They're real PDF annotations, not flattened into the page, so other apps can still move, edit, or delete them.

### Cleaning up pages
None of this changes your PDF, and you can switch back to the original pages at any time.

- **Photo Filters.** Adjust brightness and contrast, or invert a page, for a faded scan or a dim room. Remembered for each piece.
- **Manage Pages.** Skip a cover, title page, or publisher's catalogue, so the piece opens on its first page of music. Set PDFs leave skipped pages out too.
- **Trim margins.** Cut away wide scanned margins, by hand or automatically, so the music fills more of the screen, with every page at the same size.
- **Even out pages.** Straighten crooked scans and match the size of the notes from page to page, by hand or automatically.
- **Dark Mode Scores.** Show pages as light notes on a dark background, so a late-night practice session doesn't feel like staring into the sun.

### Metronome, clock, and notes
- The metronome clicks in beats, eighths, triplets, or sixteenths, and you can accent or silence any beat for gap practice. Tap a tempo in, or let it start from the piece's own. It remembers your settings for each piece.
- Keep an eye on the clock, or time yourself with the stopwatch.
- Your practice notes and practice status are a tap away, and you can keep a line of your notes over the page.

### Practice tracking

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="../.github/assets/screenshot-practice-dark.webp">
    <img alt="The Practice page, with upcoming gigs, the last seven days, the Practice List, and shelves of pieces" src="../.github/assets/screenshot-practice-light.webp" width="800">
  </picture>
</p>

- **Practice status.** Mark a piece as one you want to learn, are learning, have learned, or never want to touch again. A piece you keep practicing moves to Learning by itself (you choose how soon, or turn that off).
- **Practice List.** Line up what to work on. Each piece is checked off once you've spent some time on it that day.
- **The Practice page** puts it all in one place: your list, the days you've practiced this week, any gig in the next four weeks, and shelves of what you're learning, played lately, or just added, plus one for a binder you choose.
- **Practice History.** Look back over the last 3, 6, or 12 months, with your streaks, your weekly goal, and the pieces that are going cold.
- Rather not be tracked? One switch in User Settings turns it off.

## Plan your sets
- A setlist has a name, a gig date, a description, and any number of pieces. Add entries of your own for everything in between, like a welcome or an offering.
- Drag things into order, and Sonneck adds up the time and the pages.
- Give an entry a role, like "Prelude" or "Encore".
- **Play set** runs through the whole program in the Sheet Viewer.
- **Download set PDF** exports everything as one file, with a cover, a table of contents, and a page for each entry of your own. It's a good backup to keep on another device.
- **Copy the program** as plain text, Markdown, or an image for a bulletin or a group chat. The text versions include every piece's citation.
- Past setlists move to an archive, and you can duplicate one to start the next.

## Yours to keep
- **Any device.** Every feature works in a browser on your phone, tablet, or computer, and there are [desktop apps](../README.md#native-apps-macoswindows) for Mac and Windows.
- **Light, dark, or follow your device.**
- **A truly *responsive* app.** None of that "resize-and-rerender-everything" lag. Resize the window and it's good to go, instantly.
- **Quick to get around.** Hold `/` or `?` on any page to see its keyboard shortcuts. Right-click a piece, book, person, setlist, or binder for more, or long-press on a touch screen.
- **Share it.** With [single sign-on](oidc-setup.md) (Docker only), everyone gets their own account. Favorites, tags, notes, markings, setlists, and binders are private to each person, and you choose who can edit, upload, or delete.
- **Self-hosted.** Your library is a folder of PDFs and one SQLite database, and the database is [backed up every day](../README.md#backups--logs). No algorithm, and no callbacks to some centralized analytics server.
- **Free to leave.** A full [CSV export](../README.md#admin-cli-commands) of everything you've entered is available at any time.
