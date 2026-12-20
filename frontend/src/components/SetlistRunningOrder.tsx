import { useState } from 'react'
import { getPieceThumbnailUrl } from '../api/pieces'
import type { SetlistCardPage } from '../api/types'
import { useThumbnailVersion } from '../hooks/useThumbnailVersion'
import { cancelImageOnUnmount } from '../lib/cancelImageOnUnmount'

// A Setlists library card's picture: its running order (B of
// https://claude.ai/artifact/RBbreoRDYFASgRrnqjpaEi; mockup:
// SetlistsLibraryMockup.tsx). The first seven entries left to right in
// program order, the opener in front, overlapping more as the program
// grows, then +N. Every page takes the opener's frame: a page of another
// shape is cropped to it from the top and flush with its right edge (the
// one that shows past the page in front), so no page grows past it and
// covers the ones behind. A custom entry shows as its Set PDF stand-in page
// (a diamond and its name in italics). Sized in shares of the card's 3:2
// box, so it fills a narrow card as it does a wide one.

const PAGE_HEIGHT = 66 // % of the box
const LETTER = 8.5 / 11

export function SetlistRunningOrder({
  pages,
  entryCount,
}: {
  pages: SetlistCardPage[]
  entryCount: number
}) {
  const version = useThumbnailVersion()
  // The opener's shape, read from its thumbnail once loaded (a custom entry's
  // stand-in page is letter-shaped).
  const [openerAspect, setOpenerAspect] = useState(LETTER)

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
  // The frame's width in % of the 3:2 box: height share × shape × 2/3.
  const width =
    (PAGE_HEIGHT / 100) * (pages[0].kind === 'piece' ? openerAspect : LETTER) * (2 / 3) * 100
  // Each page starts one step after the last: a little more than a page
  // apart when there's room, closer as the program grows, all inside 92%.
  const step = pages.length > 1 ? Math.min(width * 1.06, (92 - width) / (pages.length - 1)) : 0
  const left0 = (100 - (step * (pages.length - 1) + width)) / 2

  return (
    <>
      {pages.map((page, i) => (
        // The shadow sits on this wrapper, never on the score-page image
        // (Dark Mode Scores' invert would light it up).
        <span
          key={i}
          className="absolute overflow-hidden rounded-[3px] border border-border bg-white shadow-md"
          style={{
            height: `${PAGE_HEIGHT}%`,
            width: `${width}%`,
            left: `${left0 + i * step}%`,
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
              onLoad={
                i === 0
                  ? (event) => {
                      const img = event.currentTarget
                      if (img.naturalWidth && img.naturalHeight) {
                        setOpenerAspect(img.naturalWidth / img.naturalHeight)
                      }
                    }
                  : undefined
              }
              className="score-page block h-full w-full object-cover object-[right_top]"
            />
          ) : (
            // The stand-in page at its own shape, against the frame's right
            // edge, in the Set PDF's print colors.
            <span className="score-page flex h-full w-full justify-end bg-white">
              <span className="flex aspect-[8.5/11] h-full shrink-0 flex-col items-center justify-center gap-[6%] px-[12%] text-center text-[#5c5349]">
                <span className="aspect-square w-[7%] rotate-45 bg-[#b3a99e]" />
                <span className="font-display text-[7.5px] leading-tight italic">{page.name}</span>
              </span>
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
