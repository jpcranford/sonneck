import { useMutation, useQueryClient } from '@tanstack/react-query'
import {
  IconAlertTriangle,
  IconArrowLeft,
  IconBook,
  IconCheck,
  IconEyeOff,
  IconX,
} from '@tabler/icons-react'
import { confirmImport, getBookPageThumbnailUrl } from '../api/books'
import { ApiError } from '../api/client'
import type { Piece as ApiPiece, Tag } from '../api/types'
import { personCreditPart } from '../lib/joinNames'
import type { Piece } from '../lib/pieceSplitLogic'
import { cancelImageOnUnmount } from '../lib/cancelImageOnUnmount'
import { TOTAL_WIZARD_STEPS } from './BookUploadWizard'
import { counted } from '../lib/localeFormat'

// Book Upload Wizard, Screen 6 of 6: "Ready to import" (design doc §5's
// "Confirm" step). Real build of UploadBookConfirmMockup.tsx
// (/mockup/upload-book-confirm, kept as a standing design reference) —
// same read-only review + stripe-animation Import button, now a real
// confirmImport mutation tied to mutation.isPending instead of a
// setTimeout. The success screen itself lives in BookUploadWizard.tsx,
// not here — see this component's onImported prop.

const CURRENT_STEP = 6

export interface NamedPiece extends Piece {
  title: string
  composer: Tag[]
  arranger: Tag[]
}

// Academic p./pp. convention app-wide (singular vs. a range), same as
// PiecePage.tsx/BookDetailsPage.tsx — this card grid had drifted to a
// bare "pp" with no period and no singular form. Displays the
// printed-PDF-offset-adjusted range (matching what actually gets written
// to SourcePageStart/SourcePageEnd at import) rather than the raw
// physical position.
function formatPageRange(piece: Piece, pageOffset: number): string {
  const start = piece.start + pageOffset
  const end = piece.end + pageOffset
  return end !== start ? `pp. ${start}–${end}` : `p. ${start}`
}

// Composer-or-arranger: fuses arranger onto composer ("X, arr. Y"), same
// convention as everywhere else in this app — arranger alone renders as
// "arr. Y" rather than disappearing when composer is blank (composer-or-
// arranger means a piece can legitimately have only one of the two).
// personCreditPart (lib/joinNames.ts) already implements exactly this,
// including each side's own Oxford-comma joining for 2+ names — no reason
// to hand-roll it again here now that Composer/Arranger are ordered Person
// lists (Tag[]) instead of single strings.
function composerArrangerLabel(piece: NamedPiece): string {
  return (
    personCreditPart(
      piece.composer.map((t) => t.name),
      piece.arranger.map((t) => t.name),
    ) ?? ''
  )
}

// Compacts a sorted page list into ranges — same convention as the Split
// step's Skipped pill.
function formatPageList(pages: number[]): string {
  const sorted = [...pages].sort((a, b) => a - b)
  if (sorted.length === 0) return ''
  const parts: string[] = []
  let rangeStart = sorted[0]
  let prev = sorted[0]
  for (let i = 1; i <= sorted.length; i++) {
    const current = sorted[i]
    if (current !== prev + 1) {
      parts.push(rangeStart === prev ? `${rangeStart}` : `${rangeStart}–${prev}`)
      rangeStart = current
    }
    prev = current
  }
  return parts.join(', ')
}

// The complement of every piece's range against [1, pageCount] — skipped
// pages need no separate tracking once the split is finalized; they're
// simply whatever pages no piece covers.
function deriveSkippedPages(pieces: Piece[], pageCount: number): number[] {
  const covered = new Set<number>()
  for (const piece of pieces) {
    for (let p = piece.start; p <= piece.end; p++) covered.add(p)
  }
  const skipped: number[] = []
  for (let p = 1; p <= pageCount; p++) {
    if (!covered.has(p)) skipped.push(p)
  }
  return skipped
}

interface BookUploadConfirmStepProps {
  bookId: number
  bookTitle: string
  pageCount: number
  pageOffset: number
  pieces: NamedPiece[]
  onBack: () => void
  onImported: (createdPieces: ApiPiece[]) => void
  onCancel: () => void
  cancelPending: boolean
}

export function BookUploadConfirmStep({
  bookId,
  bookTitle,
  pageCount,
  pageOffset,
  pieces,
  onBack,
  onImported,
  onCancel,
  cancelPending,
}: BookUploadConfirmStepProps) {
  const queryClient = useQueryClient()
  const skippedPages = deriveSkippedPages(pieces, pageCount)

  const importMutation = useMutation({
    mutationFn: () =>
      confirmImport(bookId, {
        // Raw physical ranges — extraction needs the real PDF position,
        // not the offset-adjusted one. pageOffset travels separately so
        // the backend can apply it only to SourcePageStart/SourcePageEnd
        // (internal/handlers/wizard.go).
        ranges: pieces.map((p) => ({ start: p.start, end: p.end })),
        pieces: pieces.map((p) => ({
          title: p.title,
          // Naturally supports more than one credited name per piece now
          // that Composer/Arranger are ordered Person lists (Tag[]) — the
          // old plain-string field could only ever send exactly one name.
          composers: p.composer.map((t) => t.name),
          arrangers: p.arranger.map((t) => t.name),
          favorite: false,
          keys: [],
          instruments: [],
          userTags: [],
        })),
        pageOffset,
      }),
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: ['books'] })
      queryClient.invalidateQueries({ queryKey: ['book'] })
      queryClient.invalidateQueries({ queryKey: ['pieces'] })
      onImported(result.pieces)
    },
  })

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-6 p-6 md:px-8">
      <div className="flex items-center justify-between">
        <button
          type="button"
          onClick={onBack}
          disabled={importMutation.isPending}
          className="flex cursor-pointer items-center gap-1.5 text-base text-ink-soft hover:text-ink disabled:opacity-45"
        >
          <IconArrowLeft size={24} />
          Back
        </button>
        <div className="flex flex-col items-end gap-1.5">
          <span className="text-xs text-ink-soft">
            Step {CURRENT_STEP} of {TOTAL_WIZARD_STEPS}
          </span>
          <div className="flex gap-1.5">
            {Array.from({ length: TOTAL_WIZARD_STEPS }, (_, i) => i + 1).map((step) => (
              <span
                key={step}
                className={`h-1 w-5 rounded-full ${
                  step < CURRENT_STEP
                    ? 'bg-accent-muted'
                    : step === CURRENT_STEP
                      ? 'bg-accent'
                      : 'bg-border'
                }`}
              />
            ))}
          </div>
        </div>
      </div>

      <div>
        <h1 className="font-display text-2xl font-medium text-ink">Ready to import</h1>
        <p className="text-sm text-ink-soft">
          Review before this creates {pieces.length} new pieces.
        </p>
      </div>

      <div className="flex items-center gap-2.5 rounded-lg border border-border bg-paper-raised px-3.5 py-3">
        <IconBook size={18} className="shrink-0 text-ink-soft" />
        <div>
          <p className="font-display text-sm font-medium text-ink">{bookTitle}</p>
          <p className="text-xs text-ink-soft">
            {pageCount} pages • {pieces.length} pieces
          </p>
        </div>
      </div>

      {skippedPages.length > 0 && (
        <div className="flex items-center gap-2 text-xs text-ink-soft">
          <IconEyeOff size={14} className="shrink-0" />
          {counted(skippedPages.length, 'page')} skipped (p.{' '}
          {formatPageList(skippedPages.map((p) => p + pageOffset))}) — won’t be included in any
          piece
        </div>
      )}

      <div className="grid grid-cols-[repeat(auto-fill,minmax(112px,1fr))] gap-3">
        {pieces.map((piece, index) => (
          <div
            key={index}
            // 2px, heavier than the usual 1px, so each piece's split color
            // holds up as its outline.
            className="overflow-hidden rounded-lg border-2 border-border bg-paper-raised"
            style={{ borderColor: piece.color }}
          >
            {/* border-b hairline between thumbnail and info text — same
                treatment as the Piece/Book Library grid cards
                (PieceGridCard.tsx/BookGridCard.tsx); this card just never
                had it. */}
            <div className="border-b border-border">
              <img
                ref={cancelImageOnUnmount}
                src={getBookPageThumbnailUrl(bookId, piece.start)}
                alt=""
                loading="lazy"
                className="score-page block h-auto w-full"
              />
            </div>
            <div className="flex flex-col gap-px px-2 py-1.5">
              <p className="truncate font-display text-sm font-medium text-ink">{piece.title}</p>
              <p className="truncate text-xs text-ink-soft">{composerArrangerLabel(piece)}</p>
              <p className="truncate text-xs text-ink-soft">{formatPageRange(piece, pageOffset)}</p>
            </div>
          </div>
        ))}
      </div>

      {importMutation.isError && (
        <p className="flex items-center gap-2 text-sm text-danger">
          <IconAlertTriangle size={16} />
          {importMutation.error instanceof ApiError
            ? importMutation.error.message
            : 'Could not import. Please try again.'}
        </p>
      )}

      {/* Cancel upload shares this row with Import — see
          BookUploadAboutStep.tsx's own comment on this same row for the
          full placement/styling reasoning. Disabled once the import
          request is in flight, same reasoning as Import's own disabled
          state right next to it — nothing left to cancel by then. */}
      <div className="flex items-center justify-between border-t border-border pt-5">
        <button
          type="button"
          onClick={onCancel}
          disabled={cancelPending || importMutation.isPending}
          className="flex cursor-pointer items-center gap-1.5 text-base text-danger hover:text-danger-strong disabled:opacity-45"
        >
          <IconX size={24} />
          Cancel upload
        </button>
        <button
          type="button"
          onClick={() => importMutation.mutate()}
          disabled={importMutation.isPending}
          className="relative flex min-w-[190px] shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-md bg-accent-fill px-4 py-2.5 font-display font-medium whitespace-nowrap text-white"
        >
          {importMutation.isPending && (
            <span
              aria-hidden="true"
              className="absolute inset-y-0 -left-14 w-[calc(100%+56px)] animate-stripe-move bg-[length:56px_56px] [background-image:repeating-linear-gradient(45deg,rgba(255,255,255,0.3)_0,rgba(255,255,255,0.3)_10px,transparent_10px,transparent_20px)] will-change-transform motion-reduce:animate-none motion-reduce:opacity-60"
            />
          )}
          <span className="relative z-10 flex items-center gap-1.5">
            {!importMutation.isPending && (
              <>
                <IconCheck size={16} />
                Import {pieces.length} Pieces
              </>
            )}
            {importMutation.isPending && `Importing ${pieces.length} pieces…`}
          </span>
        </button>
      </div>
    </div>
  )
}
