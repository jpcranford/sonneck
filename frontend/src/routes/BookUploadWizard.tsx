import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useMutation } from '@tanstack/react-query'
import { IconBook2, IconCheck } from '@tabler/icons-react'
import { cancelBookUpload, getBook } from '../api/books'
import { searchPieces } from '../api/pieces'
import { ApiError } from '../api/client'
import type { Book, Piece as ApiPiece, Tag } from '../api/types'
import { useDebouncedValue } from '../hooks/useDebouncedValue'
import { joinNames } from '../lib/joinNames'
import { computeLayout, type PageAssignments, type Piece } from '../lib/pieceSplitLogic'
import { scrollAppContentToTop } from '../lib/scrollContainer'
import {
  clearWizardDraft,
  loadWizardDraft,
  saveWizardDraft,
  type WizardDraftStep,
} from '../lib/useWizardDraft'
import { BookUploadFileStep } from './BookUploadFileStep'
import { BookUploadAboutStep } from './BookUploadAboutStep'
import { BookUploadSplitStep } from './BookUploadSplitStep'
import { BookUploadTitlesStep } from './BookUploadTitlesStep'
import { BookUploadConfirmStep, type NamedPiece } from './BookUploadConfirmStep'
import { confirmAction, showAlert } from '../lib/dialogs'
import { counted, nounFor, plural } from '../lib/localeFormat'

// Book Upload Wizard (design doc §5) — the real, wired-up container that
// replaces UploadPage.tsx's old "coming soon" placeholder for
// `stage === 'book'`. Owns the wizard's cross-step state (the split's
// page assignments and each piece's title/composer are lifted here, not
// local to their own step components, so Back navigation doesn't lose
// them) and orchestrates the 6 steps, each ported from its own locked
// `/mockup/upload-book-*` reference — see each step file's own comment
// for what changed porting it from fixture data to the real API.

export const TOTAL_WIZARD_STEPS = 6

type WizardStep = 'file' | WizardDraftStep

const EMPTY_ASSIGNMENTS: PageAssignments = {
  starts: new Set(),
  skips: new Set(),
  shared: new Set(),
}

// The locked truncation rule (design doc §5's Confirmation screen,
// verified against the locked artifact's own worked example before being
// wired in): ≤3 pieces lists every title in full; >3 lists the first two
// titles, then "and N more pieces" where N is the remainder.
function formatImportedTitlesSentence(titles: string[]): string {
  const quoted = titles.map((t) => `“${t}”`)
  const verb = plural(quoted.length, { one: 'is', other: 'are' })
  if (quoted.length <= 3) {
    const list =
      quoted.length === 1
        ? quoted[0]
        : quoted.length === 2
          ? `${quoted[0]} and ${quoted[1]}`
          : `${quoted[0]}, ${quoted[1]}, and ${quoted[2]}`
    return `${list} ${verb} now in your library.`
  }
  const remainder = quoted.length - 2
  return `${quoted[0]}, ${quoted[1]}, and ${remainder} more ${nounFor(remainder, 'piece')} are now in your library.`
}

// Reuses UploadPage.tsx's own "done" convention (IconCheck,
// same button copy/style) rather than duplicating it as a new pattern —
// generalized here for N pieces via the truncation rule above, since that
// single-piece screen's own JSX is typed around exactly one Piece and
// doesn't generalize cleanly without changing its own behavior.
function ImportSuccessScreen({
  pieces,
  bookId,
  onDone,
}: {
  pieces: ApiPiece[]
  bookId: number
  onDone: () => void
}) {
  return (
    <div className="flex w-full flex-1 flex-col items-center justify-center gap-6 p-8">
      <div className="flex w-full max-w-md flex-col items-center gap-3 text-center">
        <IconCheck size={48} className="text-ink-soft" />
        <h1 className="font-display text-2xl font-medium text-ink">
          {counted(pieces.length, 'piece')} imported
        </h1>
        <p className="text-sm text-ink-soft">
          {formatImportedTitlesSentence(pieces.map((p) => p.title))}
        </p>
        <div className="mt-1 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={onDone}
            className="cursor-pointer rounded-md border border-border bg-paper-raised px-4 py-2 font-display font-medium whitespace-nowrap text-ink hover:border-accent"
          >
            Upload another file
          </button>
          <Link
            to={`/books/${bookId}`}
            className="flex cursor-pointer items-center gap-1.5 rounded-md border border-transparent bg-accent-fill px-4 py-2 font-display font-medium whitespace-nowrap text-white hover:bg-accent-fill/90"
          >
            <IconBook2 size={16} />
            Open book
          </Link>
        </div>
      </div>
    </div>
  )
}

type PieceFields = { title: string; composer: Tag[]; arranger: Tag[] }

// Carries a piece's already-typed fields across a Split-step revision —
// matched by (start, end) against oldPieces, not by array position, so a
// piece that's genuinely unchanged (same page range, just shifted to a
// different index because a split elsewhere added/removed a piece) keeps
// what was already typed for it. Only a piece whose own range doesn't
// exist in oldPieces at all (new, or its own boundary actually moved)
// starts blank.
function reconcilePieceFields(
  newPieces: Piece[],
  oldPieces: { start: number; end: number }[],
  oldFields: PieceFields[],
): PieceFields[] {
  return newPieces.map((piece) => {
    const oldIndex = oldPieces.findIndex((p) => p.start === piece.start && p.end === piece.end)
    return oldIndex !== -1 ? oldFields[oldIndex] : { title: '', composer: [], arranger: [] }
  })
}

interface BookUploadWizardProps {
  /** A file dropped elsewhere in the app, uploaded straight away (passed
   * through to BookUploadFileStep). */
  initialFile?: File
  onExit: () => void
}

export function BookUploadWizard({ initialFile, onExit }: BookUploadWizardProps) {
  const [step, setStep] = useState<WizardStep>('file')
  const [book, setBook] = useState<Book | null>(null)
  const [pageCount, setPageCount] = useState(0)
  const [fileSizeBytes, setFileSizeBytes] = useState<number | null>(null)
  const [pageAssignments, setPageAssignments] = useState<PageAssignments>(EMPTY_ASSIGNMENTS)
  const [pieceFields, setPieceFields] = useState<PieceFields[]>([])
  // Printed-PDF page offset (design doc §5, added post-launch) — set on
  // Screen 3 ("About this book"), lifted here for the same reason
  // pageAssignments/pieceFields are: it must survive Back navigation and
  // feed the Confirm step's import request, not just live inside the
  // About step that collects it.
  const [pageOffset, setPageOffset] = useState(0)
  const [importedPieces, setImportedPieces] = useState<ApiPiece[] | null>(null)
  // Owned here, not inside BookUploadSplitStep, specifically so it
  // survives that step unmounting on Back navigation — see that
  // component's own comment on why a plain local ref there would silently
  // break the "first tap always starts a piece" rule after a round trip.
  const touchedPagesRef = useRef<Set<number>>(new Set())
  // The piece layout (start/end pairs only) that pieceFields[i] currently
  // lines up with, index for index — read back whenever pieceFields is
  // about to be recomputed against a *new* layout (the user went back to
  // Split and changed something) so a piece whose start/end didn't
  // actually change keeps whatever was already typed for it, instead of
  // every field blanking just because the piece *count* changed
  // elsewhere in the book. Kept as a ref, not derived fresh each render,
  // because the whole point is comparing against the layout from *before*
  // the just-applied change — pageAssignments itself no longer has that
  // once the user has edited it.
  const pieceFieldsPiecesRef = useRef<{ start: number; end: number }[]>([])
  // Tracks which bookId draft-restoration has already been checked for —
  // NOT the same as "has restoration ever run." Re-running the check on
  // every `book` update (e.g. after saving Screen 3's edits, which
  // produces a new Book object with the same id) would silently overwrite
  // whatever split/title progress the user has made since with a stale
  // snapshot from before they started. Keying this off bookId, not a
  // one-shot boolean, is what keeps restoration a one-time thing per book
  // without also re-firing on every unrelated update to that same book.
  const restoredForBookIdRef = useRef<number | null>(null)

  function applyDraft(draft: ReturnType<typeof loadWizardDraft>) {
    if (!draft) return
    const restored: PageAssignments = {
      starts: new Set(draft.pageAssignments.starts),
      skips: new Set(draft.pageAssignments.skips),
      shared: new Set(draft.pageAssignments.shared),
      single: new Set(draft.pageAssignments.single),
      double: new Set(draft.pageAssignments.double),
    }
    setPageAssignments(restored)
    setPieceFields(draft.pieceFields)
    // Keeps the reconciliation ref aligned with what's actually being
    // restored — without this, the *first* Split-step revision after a
    // restore would compare against whatever pre-restore layout (likely
    // empty) happened to be in the ref, and reset every field.
    pieceFieldsPiecesRef.current = computeLayout(restored, draft.pageCount).map((p) => ({
      start: p.start,
      end: p.end,
    }))
    setPageOffset(draft.pageOffset)
    // Approximation, not exact: a page that was touched and cycled back to
    // fully "normal" wouldn't appear in any of these sets, so it would be
    // (incorrectly, but harmlessly) treated as never-touched again after a
    // restore. Acceptable for a reload-recovery path — the worst case is
    // one extra forced "start" tap on such a page, not data loss.
    touchedPagesRef.current = new Set([
      ...restored.starts,
      ...restored.skips,
      ...restored.shared,
      ...(restored.single ?? []),
      ...(restored.double ?? []),
    ])
  }

  // Resuming on mount — the actual fix for "restore on return to an
  // in-progress import": a hard reload resets *this component's own*
  // step/book state to nothing, and resets UploadPage.tsx's `stage` back
  // to 'landing' too, so the book-keyed effect further down (which only
  // fires once a fresh upload hands back a matching bookId) never gets a
  // chance to run on its own after a reload — nothing re-uploads
  // anything. This checks for a draft immediately on mount, and if found,
  // re-fetches the real Book by id (the draft only stores the id) before
  // jumping straight to whatever step was in progress.
  const [initialDraft] = useState(() => loadWizardDraft())
  const [resuming, setResuming] = useState(!!initialDraft)

  useEffect(() => {
    if (!initialDraft) return
    let cancelled = false
    Promise.all([getBook(initialDraft.bookId), searchPieces({ sourceBookId: initialDraft.bookId })])
      .then(([fetchedBook, bookPieces]) => {
        if (cancelled) return
        // Its import was finished somewhere else (another device or tab), so
        // the draft is left over: nothing to resume.
        if (bookPieces.length > 0) {
          clearWizardDraft()
          setResuming(false)
          return
        }
        restoredForBookIdRef.current = initialDraft.bookId
        setBook(fetchedBook)
        setPageCount(initialDraft.pageCount)
        applyDraft(initialDraft)
        setStep(initialDraft.step)
        setResuming(false)
      })
      .catch(() => {
        // The book behind this draft no longer exists (deleted since) or
        // couldn't be fetched — a stale draft pointing nowhere useful.
        // Clear it and just start fresh rather than getting stuck.
        if (!cancelled) {
          clearWizardDraft()
          setResuming(false)
        }
      })
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- initialDraft is captured once via useState's lazy initializer specifically so this effect runs exactly once, at mount; it's intentionally not meant to re-run if it were ever reassigned (it never is).
  }, [])

  // Covers a different, narrower case than the mount-time resume above:
  // the user goes Back to the file step *within the same session* (no
  // reload) and re-uploads the exact same file. The backend dedupes on
  // hash and hands back the same bookId, so this picks its draft back up
  // without the user having lost anything, even though no reload/remount
  // ever happened for the mount-time effect to catch.
  useEffect(() => {
    if (!book || restoredForBookIdRef.current === book.id) return
    restoredForBookIdRef.current = book.id
    const draft = loadWizardDraft()
    if (draft && draft.bookId === book.id) {
      // Deliberate: pulling in outside data (localStorage) on a specific
      // external trigger (a genuinely new bookId becoming available), not
      // a same-render feedback loop — same justification/precedent as
      // Modal.tsx's and EditBookModal.tsx's own use of this disable.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      applyDraft(draft)
    }
  }, [book])

  // Debounced separately from pieceFields itself — the Titles step
  // (BookUploadTitlesStep.tsx) already flushes pieceFields immediately on
  // every blur/tag-pick (a hard guarantee independent of its own 300ms
  // keystroke-debounce, per that file's own comment), which is correct
  // and cheap as a plain state update. But this effect's own
  // saveWizardDraft call is a *synchronous* JSON.stringify +
  // localStorage.setItem of the whole draft — with 200+ pieces, doing
  // that on every single flush (not just every keystroke, every blur and
  // every composer/arranger pick) is what actually made the step "slow to
  // a crawl": each edit forced a full-draft serialize/write on the main
  // thread, growing more expensive as more pieces accumulate real title/
  // composer/arranger content. Debouncing just the localStorage write
  // (not the React state, which stays immediate for Back-navigation
  // correctness) coalesces a burst of edits into one write — same
  // "recovery convenience, not a hard guarantee" tradeoff this file's own
  // 300ms watch()-debounce already accepts, just extended to cover the
  // disk write too.
  const debouncedPieceFields = useDebouncedValue(pieceFields, 500)

  // Memoized specifically so BookUploadTitlesStep's memoized per-row
  // components (DesktopPieceRow/MobilePieceRow) can actually bail out of
  // re-rendering on an unrelated row's edit — pageAssignments/pageCount
  // are untouched while editing pieceFields at the Titles step, so this
  // keeps returning the exact same `pieces` array (and same per-piece
  // object references) across every pieceFields-triggered re-render.
  // Without this, computeLayout would build a brand-new array of brand-
  // new objects on every render regardless, defeating React.memo's own
  // shallow prop comparison on `piece` for every single row. Must sit
  // above every early return below (Rules of Hooks) — it used to be a
  // plain (non-hook) local a few dozen lines further down, back when it
  // didn't need to survive across renders.
  const pieces = useMemo(
    () => computeLayout(pageAssignments, pageCount),
    [pageAssignments, pageCount],
  )

  useEffect(() => {
    if (!book || step === 'file') return
    saveWizardDraft({
      bookId: book.id,
      step,
      pageCount,
      pageAssignments: {
        starts: [...pageAssignments.starts],
        skips: [...pageAssignments.skips],
        shared: [...pageAssignments.shared],
        single: [...(pageAssignments.single ?? [])],
        double: [...(pageAssignments.double ?? [])],
      },
      pieceFields: debouncedPieceFields,
      pageOffset,
    })
  }, [book, step, pageCount, pageAssignments, debouncedPieceFields, pageOffset])

  function handleUploaded(uploadedBook: Book, uploadedPageCount: number, size: number) {
    setBook(uploadedBook)
    setPageCount(uploadedPageCount)
    setFileSizeBytes(size)
    // A fresh upload always starts clean — carrying over split/title state
    // from whatever book was previously in progress here (e.g. the user
    // went Back to the file step and picked a different file) wouldn't
    // make sense against a different page count. If this turns out to be
    // the same book (hash-deduped server-side, same id returned), the
    // restore effect above will pick its draft back up right after this.
    setPageAssignments(EMPTY_ASSIGNMENTS)
    setPieceFields([])
    pieceFieldsPiecesRef.current = []
    setPageOffset(0)
    touchedPagesRef.current = new Set()
    setStep('about')
  }

  function handleImported(pieces: ApiPiece[]) {
    clearWizardDraft()
    setImportedPieces(pieces)
  }

  // Cancel upload (design doc §5, added post-launch) — only reachable from
  // the 'about'/'split'/'titles'/'confirm' steps below, never 'file': by
  // the time any of those renders, handleUploaded has already run and
  // `book` is a real, server-side row with an uploaded PDF, which is
  // exactly the state this needs to clean up: its file and cached page
  // thumbnails go with it. Never deleteBook, which takes a book's pieces
  // too: a book that turns out to be finished (imported meanwhile in another
  // tab, say) is refused by the server, and opened instead.
  const navigate = useNavigate()
  const cancelUploadMutation = useMutation({
    mutationFn: () => cancelBookUpload(book!.id),
    onSuccess: () => {
      clearWizardDraft()
      onExit()
    },
    onError: (error) => {
      showAlert(error instanceof ApiError ? error.message : 'Could not cancel this upload.')
      if (error instanceof ApiError && error.status === 409) {
        clearWizardDraft()
        navigate(`/books/${book!.id}`, { state: { backLabel: 'Upload' } })
      }
    },
  })

  async function handleCancelUpload() {
    const confirmed = await confirmAction({
      title: 'Cancel this upload?',
      message:
        'The uploaded file and its generated page previews will be permanently removed from the server.',
      confirmLabel: 'Cancel upload',
    })
    if (!confirmed) return
    cancelUploadMutation.mutate()
  }

  if (resuming) {
    return (
      <div className="flex flex-1 items-center justify-center p-8">
        <p className="text-ink-soft">Resuming your in-progress import…</p>
      </div>
    )
  }

  if (importedPieces && book) {
    return <ImportSuccessScreen pieces={importedPieces} bookId={book.id} onDone={onExit} />
  }

  if (step === 'file' || !book) {
    return (
      <BookUploadFileStep initialFile={initialFile} onBack={onExit} onUploaded={handleUploaded} />
    )
  }

  if (step === 'about') {
    return (
      <BookUploadAboutStep
        book={book}
        pageCount={pageCount}
        fileSizeBytes={fileSizeBytes}
        pageOffset={pageOffset}
        onPageOffsetChange={setPageOffset}
        onBack={() => setStep('file')}
        onNext={(updatedBook) => {
          setBook(updatedBook)
          setStep('split')
        }}
        onCancel={handleCancelUpload}
        cancelPending={cancelUploadMutation.isPending}
      />
    )
  }

  if (step === 'split') {
    return (
      <BookUploadSplitStep
        bookId={book.id}
        pageCount={pageCount}
        pageOffset={pageOffset}
        pageAssignments={pageAssignments}
        onChange={setPageAssignments}
        touchedPagesRef={touchedPagesRef}
        onBack={() => setStep('about')}
        onCancel={handleCancelUpload}
        cancelPending={cancelUploadMutation.isPending}
        onNext={() => {
          const pieces = computeLayout(pageAssignments, pageCount)
          // Reconcile by (start, end), not array position — a piece
          // whose range didn't actually change keeps whatever was
          // already typed for it even if the split elsewhere shifted it
          // to a different index (or changed the total piece count).
          // Only a piece that's new, or whose own boundary moved, starts
          // blank. oldPieces is captured here, into a plain local — not
          // read as pieceFieldsPiecesRef.current from inside the
          // setPieceFields updater below, since that updater runs
          // deferred (React invokes it during its own update-processing
          // pass, not synchronously on this line) and would otherwise see
          // whatever the ref has *already been reassigned to* by the next
          // statement, comparing the new layout against itself.
          const oldPieces = pieceFieldsPiecesRef.current
          setPieceFields((currentFields) => reconcilePieceFields(pieces, oldPieces, currentFields))
          pieceFieldsPiecesRef.current = pieces.map((p) => ({ start: p.start, end: p.end }))
          setStep('titles')
          // Steps aren't real routes (see this file's own top comment —
          // one component, local `step` state, no router involved), so
          // nothing scrolls back to top automatically the way a real
          // navigation would. The Split step's own page grid can run long
          // enough to scroll well past the fold reviewing splits; without
          // this, landing on Titles mid-scroll could show a middle
          // section of that step instead of its own top, reading as a
          // broken transition rather than a new step starting.
          // scrollAppContentToTop, not window.scrollTo — this app's real
          // scroll container is a specific inner div (AppShell.tsx), not
          // window; confirmed live (a first pass using window.scrollTo
          // was a silent no-op, only caught by actually driving the
          // wizard through a scroll+Next sequence, not by the type-check
          // passing).
          scrollAppContentToTop()
        }}
      />
    )
  }

  if (step === 'titles') {
    return (
      <BookUploadTitlesStep
        bookId={book.id}
        // Composer/Arranger are ordered Person lists now (composer/
        // arranger overhaul, migration 00020) — joined to a plain string
        // here, since BookUploadTitlesStep only needs them for a
        // presence check and a display string.
        bookComposer={joinNames(book.composer.map((p) => p.name)) || null}
        bookArranger={joinNames(book.arranger.map((p) => p.name)) || null}
        bookImslpNumber={book.imslpNumber}
        pageOffset={pageOffset}
        pageCount={pageCount}
        pieces={pieces}
        pieceFields={pieceFields}
        onChange={setPieceFields}
        onBack={() => setStep('split')}
        onNext={() => setStep('confirm')}
        onCancel={handleCancelUpload}
        cancelPending={cancelUploadMutation.isPending}
      />
    )
  }

  const namedPieces: NamedPiece[] = pieces.map((piece, i) => ({
    ...piece,
    title: pieceFields[i]?.title ?? '',
    composer: pieceFields[i]?.composer ?? [],
    arranger: pieceFields[i]?.arranger ?? [],
  }))
  return (
    <BookUploadConfirmStep
      bookId={book.id}
      bookTitle={book.bookTitle}
      pageCount={pageCount}
      pageOffset={pageOffset}
      pieces={namedPieces}
      onBack={() => setStep('titles')}
      onImported={handleImported}
      onCancel={handleCancelUpload}
      cancelPending={cancelUploadMutation.isPending}
    />
  )
}
