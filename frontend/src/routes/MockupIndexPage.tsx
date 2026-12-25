import { Link } from 'react-router-dom'
import { WIDE_CONTENT_MAX_W } from '../lib/layout'
import { useMockupTitle } from '../lib/useMockupTitle'

// Quick and dirty — just a way to find the mockups without memorizing URLs.
// Add a row to the fitting section whenever a new one gets built. These pages are kept around
// on purpose (design references, future experimentation), not deleted once
// whatever they were mocking gets built for real.
interface Mockup {
  to: string
  name: string
  /** What the page shows and what to try on it: at most 50 words. */
  note: string
  /** What's open for testing on it, each item at most 20 words, shown as a
   * bulleted list under a bold "Currently testing:" (not counted in the note's 50).
   * Remove an item once it no longer needs testing, and the field with the
   * last one. */
  testing?: string[]
}

const SECTIONS: { title: string; mockups: Mockup[] }[] = [
  {
    title: 'App Styling',
    mockups: [
      {
        to: '/mockup/style-sampler',
        name: 'Style Sampler',
        note: "The app's visual style at a glance: every color token and where it's used, hard-coded colors, an example window, every type size and weight, every button and field style, and the shared controls, live. Colors and styles come from index.css and the source; the controls list is hand-kept.",
      },
      {
        to: '/mockup/states',
        name: 'Empty, Error & Loading States',
        note: 'Every empty, error and loading state in the app on one page, with Empty / Error / Loading and Light / Dark switches. Each is a hand-kept copy of the real markup, labeled with where the real one lives.',
      },
      {
        to: '/mockup/shortcut-help',
        name: 'Shortcut Help',
        note: "Hold / or ? for about a second to see a corner card of the page's keyboard shortcuts; let go to hide it. Pick a page and the viewer's permissions: keys they can't use are left off.",
        testing: [
          'Option+1–9 opens sidebar items in the real app; a plain digit does nothing.',
          'On Windows, Alt+1–9 does the same, and the help card says Alt.',
        ],
      },
      {
        to: '/mockup/mobile-nav-drawer',
        name: 'Mobile Nav — Left Drawer',
        note: 'Replaces the sidebar’s permanent mobile icon rail with a top bar + slide-in drawer below 768px. Not nested in AppShell — renders the real Sidebar for desktop, a new top bar + drawer for mobile.',
      },
      {
        to: '/mockup/sidebar',
        name: 'Sidebar',
        note: 'The whole sidebar: nav, Upcoming Sets, Binders (pinned first or only pinned, up to 5; its ⋯ holds Reorder Pinned… and the switch) and the account menu. Collapse the rail for the setlist letters and the Binders flyout; narrow the window for the phone drawer.',
        testing: [
          'The Binders ⋯ menu opens upward near the foot of a short window.',
          'Right-click or long-press a setlist or binder (setlist letters too) for its menu.',
        ],
      },
      {
        to: '/mockup/device-info',
        name: 'Device Info',
        note: 'Not a screen mockup — a live diagnostic reference (window/screen size, orientation, devicePixelRatio, current Tailwind breakpoint tier, active nav mode) for the responsive-layout pass across phone/tablet/ultrawide/e-ink widths.',
      },
    ],
  },
  {
    title: 'Libraries',
    mockups: [
      {
        to: '/mockup/piece-library',
        name: 'Piece Library — Sort/Filter',
        note: 'The Piece Library toolbar: a Filters button (its icon solid while any filter is on) opening a slide-in drawer (Key, Instrument, Sheet Type, Tags, Status, Favorite, a two-knob Pages range), and the Sort control. With a search or filter on, Save as binder ends the chip row.',
      },
      {
        to: '/mockup/books-library',
        name: 'Books Library — Sort/Filter',
        note: 'Grid/list match the real BookGridCard/BookListCard, with the Piece Library’s Filter Drawer and Sort, adjusted for Books’ lighter facets. Right-click or long-press a book for its menu: Add to Binder adds the whole book. Interactive against 8 fixture books.',
        testing: ['Grid covers drawn as books: a spine crease and a sliver of pages, both themes.'],
      },
      {
        to: '/mockup/people-library',
        name: 'People Library',
        note: 'Composer/arranger overhaul — real toolbar/grid/list/Filter Drawer shell (same system as Piece/Books Library) with the oval Person card and the "Show all composers" default (>2-piece) filter. Genuinely interactive against 17 fixture people.',
      },
      {
        to: '/mockup/setlists-library',
        name: 'Setlists Library',
        note: "The Setlists page: Active and Archived sections of cards, each topped by its program's pages in running order. Each card's right-click menu works: Archive or Unarchive with a confirmation, Duplicate, Edit Setlist and Delete. New Setlist and Edit Setlist open the real Edit Setlist window.",
        testing: [
          'Empty states: switch Library to Only archived, then No setlists.',
          'The running-order picture: long programs, landscape pages, custom entries, the empty Summer Lawn Concert.',
        ],
      },
      {
        to: '/mockup/binders-library',
        name: 'Binders Library',
        note: 'Every binder on a plain page like Setlists: Pinned over All binders, each a fan of three of its pages, picked afresh each visit. Try a card’s right-click menu (pinning a sixth asks which to replace), New Binder and its caret (N), and “None yet” for the empty page.',
        testing: ['Two cards across on a phone; the fan fills each card.'],
      },
      {
        to: '/mockup/add-to-setlist',
        name: 'Add to Setlist',
        note: "A Library card's right-click or long-press menu: the practice status strip at the top, Add to Setlist with its setlist picker, Add to Binder with its checkbox picker (a smart binder's match unticks to hide), and Add to or Remove from Practice List.",
        testing: [
          'New Setlist… at the foot of the setlist picker, as in Add to Binder.',
          'The picker opens with every live set the piece is in, undated ones included.',
        ],
      },
    ],
  },
  {
    title: 'Details Pages',
    mockups: [
      {
        to: '/mockup/piece-details',
        name: 'Piece Details',
        note: 'Reference sample for the Piece Details page (§14). Play opens the Sheet Viewer mockup; the list icon adds the piece to the Practice List; the binder icon opens Add to Binder. ⋯ › Manage Pages skips pages at the start and end: the sample begins on a skipped title page.',
        testing: [
          "In Chrome's full screen, Esc closes an open window first, and only then leaves full screen.",
        ],
      },
      {
        to: '/mockup/edit-piece-modal',
        name: 'Edit Piece Modal',
        note: 'Piece Properties Edit Menu (§15) design mockup.',
      },
      {
        to: '/mockup/citation-logic',
        name: 'Citation Logic',
        note: 'Not a screen mockup — a decision-flow reference for buildCitation (internal/handlers/citation.go), kept in sync under the same mockup-parity rule whenever the real branching logic changes. Every example citation is copied verbatim from a passing citation_test.go case.',
      },
      {
        to: '/mockup/book-details',
        name: 'Book Details',
        note: 'Book Details: the header card, then the book’s pieces in a grid or list. The cover’s camera badge uploads a cover; right-click it to remove one. Its binder button adds the whole book to a binder, which keeps following it; a binder holding some of its pieces says how many.',
        testing: ['The cover’s camera badge, in place of the toolbar’s photo button.'],
      },
      {
        to: '/mockup/binder-details',
        name: 'Binder Details',
        note: 'A binder’s page: the details toolbar, the title, a summary led by Smart or Manual binder, then search, Filters, Sort and grid/list. Recital Rep and Sunday Prelude each hold a book: remove one of its pieces, then see Edit Binder (E), which also adds books.',
        testing: [
          'Header actions shrink to icons on a phone; the toolbar wraps like the library’s.',
          'Scrolled down, the toolbar sticks with a name, Pin and Edit row above it.',
        ],
      },
      {
        to: '/mockup/edit-book-modal',
        name: 'Edit Book Modal',
        note: 'Book Properties Edit Menu (§16) design mockup, incl. the animated Save-progress button.',
      },
      {
        to: '/mockup/person-details',
        name: 'Person Details',
        note: "A person's page, for one sample composer: the header with portrait (upload, or search Wikipedia, then crop), bio and book credits, a grid or list of works, and the Split People window.",
      },
      {
        to: '/mockup/edit-person-modal',
        name: 'Edit Person Modal',
        note: "Composer/arranger overhaul — Name/Biography/Birth year/Death year, deliberately minimal (no portrait field — that stays on the camera badge). Wikipedia autofill button mimics the real ImslpAutofillButton's states/behavior via a mock lookup.",
      },
      {
        to: '/mockup/setlist-details',
        name: 'Setlist Details',
        note: "Setlist Details: gig date, roles, custom entries (one with a note, one counted as music with a role), a piece with a description, each row's right-click menu and the Archive confirmation. Play Set opens the Sheet Viewer mockup on the set; its caret adds every piece to the Practice List.",
      },
      {
        to: '/mockup/edit-setlist',
        name: 'Edit Setlist',
        note: 'The Edit Setlist window: a Setlist Details tab (name, gig date, description) and a Program Order tab (add pieces or custom entries, drag to reorder, edit in place). Buttons open its New Setlist state or land on the Program tab. Nothing is saved until Save Setlist.',
      },
      {
        to: '/mockup/edit-entry',
        name: 'Edit Entry',
        note: "The window for one custom setlist entry (name, duration, Count as music, a role while counted as music, notes), opened from its right-click Edit Entry on Setlist Details. Edit Setlist's Program tab edits the same fields in place.",
        testing: ['Turn Count as music on and off: Role appears and goes.'],
      },
      {
        to: '/mockup/setlist-program-page',
        name: 'Download Set PDF',
        note: "The Set PDF's generated pages in order: Cover, Table of Contents, the stand-in page for a custom entry, and Colophon, drawn in real points. Switches for the previewed entry and the page size (Letter or A4) exist only here.",
      },
    ],
  },
  {
    title: 'Sheet Viewer',
    mockups: [
      {
        to: '/mockup/practice-dashboard',
        name: 'Practice Dashboard',
        note: 'Where the sidebar’s Practice lands: gigs under 4 weeks away, shelves to add from (+, drag, right-click; Show more), the last one a binder you pick from its heading, and the week and Practice List at the right. The Mockup line switches gigs, practice history, Track practice and binders.',
        testing: ['Customize the week on one device; it shows the same on another.'],
      },
      {
        to: '/mockup/practice-history',
        name: 'Practice History',
        note: "A summary, week rows in columns (newest first on phones; gig days ringed yellow), the picked week's pieces at the right (a popover on phones), and pieces by how recently played. Pick the span at the top right; the Mockup line switches goal, week start and history length.",
        testing: [
          'Pick weeks in both goal modes; older weeks use the target set then.',
          'Phone: the popover points at its week, scrolls with it, closes on a tap away.',
          'Scroll a long span: the week panel and weekday letters float; the panel never runs off the screen.',
          'Weekly target: end a custom range mid-week; that week is still judged whole.',
          'Phone: the newest week leads, and rows are easy to tap.',
        ],
      },
      {
        to: '/mockup/pen-playground',
        name: 'Pen Playground',
        note: 'Tune the Sheet Viewer’s pen and highlighter with a stylus: write on blank staves and every stroke redraws as the sliders move. Shows the old pen underneath, the raw stylus points, and the last stroke enlarged.',
        testing: ['In the real viewer with a stylus: short strokes look as they do here.'],
      },
      {
        to: '/mockup/sheet-viewer',
        name: 'Sheet Viewer',
        note: 'The full-screen practice and performance mode on a piece you pick: toolbar, tap zones and keys, clock, metronome, Info, Practice Notes, Display (more pages on bigger screens, Piece Preparation: skipped pages, trimming, evening out), the Practice List and Annotate. Benedictus opens past its cover. The Mockup panel picks the piece, theme and entry point.',
        testing: [
          "In Chrome's full screen, Esc closes a panel, then arms Exit; F leaves full screen.",
          'Trim margins on an iPad (real viewer): Auto trim, Auto all pages, and offering a dragged frame to every page.',
          'Even out pages on an iPad (real viewer): Auto, the ruler and magnifier under a finger, sharpness after Done.',
          'Display, step 3, Even out pages (trim first; real viewer too): Auto all pages on a crooked scan, such as Allegro.',
          'Adjust page opens a panel for fixing a page by hand (at the foot on a phone); a dot marks adjusted pages.',
          'Annotate a straightened page: marks land where you draw and stay on the music.',
          'Screen stays awake over your home-network address: leave a page open past auto-lock, Low Power Mode too.',
          'Select (S in Annotate): loop around marks or tap one, then drag, recolor, duplicate or delete.',
          'Select on an iPad (real viewer too) with a Pencil and a finger: loops, taps and drags.',
          'Annotate on an iPad in portrait: two rows, the tools right-aligned under Done.',
          "The Annotate button, outlined like the app's buttons: light, dark, labeled and icon-only.",
          'Info opens from the title (tap the piece name); no Info button on the right.',
        ],
      },
    ],
  },
  {
    title: 'Upload Flows',
    mockups: [
      {
        to: '/mockup/drop-to-upload',
        name: 'Drop to Upload',
        note: 'Drag-and-drop upload anywhere in the app (§13), design B: a "Drop to upload" overlay, then "Is this a piece or a book?" with the Upload page’s own cards. Refuses multiple files, non-PDFs, a second book while a draft exists, and viewers without upload. Drag a real PDF over the page.',
      },
      {
        to: '/mockup/upload-piece-about',
        name: 'Upload Piece — About This Piece',
        note: 'Single-piece Upload flow\'s "details" step — Title/Composer/Arranger/Year Written/IMSLP No. always visible, the rest behind "More details", "From a book?" and "Copyright". The IMSLP number from the filename autofills blank fields shortly after the screen appears, as the book upload does.',
      },
      {
        to: '/mockup/upload-book-about',
        name: 'Upload — About This Book',
        note: 'Book Upload Wizard (§5), screen 3 of 6 — book-metadata entry with the sticky cover column, plus a printed-vs-PDF page number offset field under the cover cycler.',
      },
      {
        to: '/mockup/upload-book-split',
        name: 'Upload — Split the Book',
        note: 'Book Upload Wizard (§5), screen 4 of 6 — interactive page grid, tap to mark/skip/share, drag to range-select.',
      },
      {
        to: '/mockup/upload-book-titles',
        name: 'Upload — Name Each Piece',
        note: 'Book Upload Wizard (§5), screen 5 of 6 — Title/Composer table with live validation and a page preview overlay.',
      },
      {
        to: '/mockup/upload-book-confirm',
        name: 'Upload — Ready to Import',
        note: 'Book Upload Wizard (§5), screen 6 of 6 — read-only review, real stripe-animation import, and the success screen.',
      },
    ],
  },
  {
    title: 'Admin & Settings',
    mockups: [
      {
        to: '/mockup/user-settings',
        name: 'User Settings',
        note: 'User Settings as cards: Account (name, identity, Change Password), Appearance, Library, Sheet Viewer, Your Tags and Practice Status (create, rename, delete with a merge). Switch the identity to see the Account card change.',
        testing: [
          'Move pieces to Learning (Sheet Viewer card): each level, and Track practice off.',
        ],
      },
      {
        to: '/mockup/admin-settings',
        name: 'Admin Settings',
        note: 'One scrolling page of cards: Library Settings (fields an environment variable can lock), library counts, Version, Users (permission grid, last admin locked, delete with a confirmation) and Lookup Tables (rename, add, delete with a merge). Switch the identity to change the user list.',
      },
      {
        to: '/mockup/first-launch',
        name: 'First-Time Launch Flow',
        note: 'Multi-user support — Welcome → Library Folder → Security, with a "Preview as Docker/Native" toggle since OIDC and the folder picker both branch on runtime mode. Fixture/preview state only, no real API calls (the real flow is FirstLaunchFlow.tsx).',
      },
      {
        to: '/mockup/auth-change-flow',
        name: 'Auth Change Flow',
        note: 'The start-up flow when the sign-in method (AUTH_METHOD) has changed since the last run. Switch "Simulate detected change" for each case: an OIDC upgrade, a new password needed, a single-account downgrade, and a multi-account downgrade (choose the surviving admin, confirm the deletions).',
      },
      {
        to: '/mockup/login-screen',
        name: 'Login Screen',
        note: 'The sign-in screen for password and OIDC installs, and where a finished Auth Change Flow lands. Switch the preview to see the password and OIDC versions, each with and without an error.',
      },
    ],
  },
]

export function MockupIndexPage() {
  useMockupTitle('Mockup Index')

  return (
    <div className={`flex flex-1 flex-col gap-6 p-6 md:px-8 ${WIDE_CONTENT_MAX_W}`}>
      <div>
        <h1 className="font-display text-xl font-medium text-ink">Mockups</h1>
        <p className="text-sm text-ink-soft">
          Design mockups and reference samples, unlinked from the main nav. Not every page has a
          mockup; they're mostly to avoid breaking the main ones while I experiment with
          "improvements."
        </p>
      </div>
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
        {SECTIONS.map((section) => (
          <section key={section.title} className="flex flex-col gap-2">
            <h2 className="font-display text-lg font-medium text-ink">{section.title}</h2>
            <ul className="flex flex-col divide-y divide-border rounded-lg border border-border bg-paper-raised">
              {section.mockups.map((m) => (
                <li key={m.to}>
                  <Link to={m.to} className="block px-4 py-3 hover:bg-paper">
                    <p className="font-display font-medium text-ink">{m.name}</p>
                    <p className="text-sm text-ink-soft">{m.note}</p>
                    {m.testing && m.testing.length > 0 && (
                      <div className="mt-1 text-sm text-ink-soft">
                        <p className="font-bold text-ink">Currently testing:</p>
                        <ul className="list-disc pl-5">
                          {m.testing.map((item) => (
                            <li key={item}>{item}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                    <p className="text-xs text-ink-soft/60">{m.to}</p>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  )
}
