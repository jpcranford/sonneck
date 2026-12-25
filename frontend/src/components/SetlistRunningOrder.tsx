import { useState } from 'react'
import { getPieceThumbnailUrl } from '../api/pieces'
import type { SetlistCardPage } from '../api/types'
import { useThumbnailVersion } from '../hooks/useThumbnailVersion'
import { cancelImageOnUnmount } from '../lib/cancelImageOnUnmount'
import { LETTER } from '../lib/pageSize'
import { runningOrderLayout } from '../lib/runningOrder'

// A Setlists library card's picture: its running order (B of
// https://claude.ai/artifact/RBbreoRDYFASgRrnqjpaEi; mockup:
// SetlistsLibraryMockup.tsx). The first seven entries left to right in
// program order, the opener in front, overlapping more as the program
// grows, then +N. Every page keeps its own shape at one size, the same
// diagonal as a letter page's (lib/runningOrder.ts), standing on one line;
// each starts a share of its own width after the last, so a wide page
// covers no more of the next than a narrow one. A custom entry shows as its Set PDF stand-in page
// (a diamond and its name in italics). Sized in shares of the card's 3:2
// box, so it fills a narrow card as it does a wide one.

export function SetlistRunningOrder({
  pages,
  entryCount,
}: {
  pages: SetlistCardPage[]
  entryCount: number
}) {
  const version = useThumbnailVersion()
  // Each thumbnail's shape, read once it loads (letter until then; a custom
  // entry's stand-in page is letter).
  const [shapes, setShapes] = useState<Record<string, number>>({})

  if (pages.length === 0) {
    return (
      <>
        {[0, 1, 2, 3].map((i) => (
          <span
            key={i}
            className="absolute h-[66%] w-[30%] rounded-[3px] border-[1.5px] border-dashed border-ink-faint bg-paper"
            style={{ left: `${14 + i * 16}%`, bottom: '14%', zIndex: 4 - i }}
          />
        ))}
        <span className="absolute inset-0 z-10 flex items-center justify-center">
          <span className="max-w-[80%] rounded-md bg-paper px-1.5 py-0.5 text-center text-xs text-ink-muted italic">
            Add pieces in Edit Setlist
          </span>
        </span>
      </>
    )
  }

  const extra = entryCount - pages.length
  const shapeKey = (page: SetlistCardPage, i: number) =>
    `${i}:${page.pieceId ?? ''}:${page.thumbnailPage ?? ''}:${page.fileHash ?? ''}`
  const { widths, lefts } = runningOrderLayout(
    pages.map((page, i) => shapes[shapeKey(page, i)] ?? LETTER),
  )

  return (
    <>
      {pages.map((page, i) => (
        // The shadow sits on this wrapper, never on the score-page image
        // (Dark Mode Scores' invert would light it up).
        <span
          key={i}
          className="absolute overflow-hidden rounded-[3px] border border-border bg-white shadow-md"
          style={{
            width: `${widths[i]}%`,
            left: `${lefts[i]}%`,
            bottom: '14%',
            zIndex: 20 - i,
          }}
        >
          {page.kind === 'piece' && page.pieceId ? (
            <img
              ref={cancelImageOnUnmount}
              src={getPieceThumbnailUrl(page.pieceId, page.thumbnailPage, version(page.fileHash))}
              alt=""
              loading="lazy"
              draggable={false}
              onLoad={(event) => {
                const img = event.currentTarget
                if (!img.naturalWidth || !img.naturalHeight) return
                const key = shapeKey(page, i)
                const shape = img.naturalWidth / img.naturalHeight
                setShapes((all) => (all[key] === shape ? all : { ...all, [key]: shape }))
              }}
              className="score-page block h-auto w-full"
            />
          ) : (
            // The stand-in page, letter-shaped, in the Set PDF's print colors.
            <span className="score-page flex aspect-[8.5/11] w-full flex-col items-center justify-center gap-[6%] bg-white px-[12%] text-center text-[#5c5349]">
              {/* Square by its padding: Safari gets aspect-square wrong here (CLAUDE.md). */}
              <span className="h-0 w-[7%] rotate-45 bg-[#b3a99e] pb-[7%]" />
              <span className="font-display text-[7.5px] leading-tight italic">{page.name}</span>
            </span>
          )}
        </span>
      ))}
      {extra > 0 && (
        <span className="absolute right-[3%] bottom-[6%] z-30 rounded-full bg-scrim px-1.5 py-0.5 text-[11px] font-semibold text-white">
          +{extra}
        </span>
      )}
    </>
  )
}
