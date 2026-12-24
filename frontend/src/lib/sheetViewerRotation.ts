import type { TrimBox } from './sheetViewerTrim'

// Where a page rotated by Even Out Pages is drawn, and where a touch on it
// falls: the geometry the page's drawing (lib/drawPage.ts), its marks
// (components/SheetViewerAnnotations.tsx) and the viewers share. The
// settings themselves are lib/sheetViewerEvenOut.ts.

/** The room a trim frame needs once its page is rotated: the rotated frame's
 * own bounds, around the same center, so nothing inside it is cut off. As
 * shares of the page, which may reach past its edges. `aspect` is the
 * page's width ÷ height. */
export function roomForRotation(box: TrimBox, deg: number, aspect: number): TrimBox {
  if (!deg) return box
  const a = (Math.abs(deg) * Math.PI) / 180
  const w = box.right - box.left
  const h = box.bottom - box.top
  const width = w * Math.cos(a) + (h / aspect) * Math.sin(a)
  const height = h * Math.cos(a) + w * aspect * Math.sin(a)
  const x = (box.left + box.right) / 2
  const y = (box.top + box.bottom) / 2
  return {
    left: x - width / 2,
    right: x + width / 2,
    top: y - height / 2,
    bottom: y + height / 2,
  }
}

/** How a page is drawn rotated: by `deg`, about this point of it (shares of
 * the page). */
export interface DrawnRotation {
  deg: number
  x: number
  y: number
}

/** A page rotated about the middle of its frame, or null for no rotation. */
export function rotationAbout(box: TrimBox, deg: number): DrawnRotation | null {
  return deg ? { deg, x: (box.left + box.right) / 2, y: (box.top + box.bottom) / 2 } : null
}

/** Where a point on screen falls on a page drawn rotated, as shares of the
 * page. `page` is where the page would be unrotated. */
export function pointOnRotated(
  page: { left: number; top: number; width: number; height: number },
  rotation: DrawnRotation | null,
  x: number,
  y: number,
): [number, number] {
  if (!rotation) return [(x - page.left) / page.width, (y - page.top) / page.height]
  const dx = x - (page.left + rotation.x * page.width)
  const dy = y - (page.top + rotation.y * page.height)
  const [px, py] = rotatedBack(rotation, dx, dy)
  return [rotation.x + px / page.width, rotation.y + py / page.height]
}

/** A distance on screen, as the rotated page has it. */
export function rotatedBack(
  rotation: DrawnRotation | null,
  dx: number,
  dy: number,
): [number, number] {
  if (!rotation) return [dx, dy]
  const a = (-rotation.deg * Math.PI) / 180
  return [dx * Math.cos(a) - dy * Math.sin(a), dx * Math.sin(a) + dy * Math.cos(a)]
}
