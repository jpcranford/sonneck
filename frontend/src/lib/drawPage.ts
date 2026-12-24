import { roomForRotation, rotationAbout } from './sheetViewerRotation'
import type { TrimBox } from './sheetViewerTrim'
import { isWebKit } from './webkit'

// Draws a Sheet Viewer page onto a canvas at the screen's own size, rotated
// if Even Out Pages rotated it. Rotating the finished drawing on screen (CSS)
// would soften it, about a fifth of its sharpness at the staff lines, so a
// rotated page is drawn rotated, straight from the 300ppi page.

/** A page drawn rotated: how far, and the frame it's trimmed to, whose
 * middle it's rotated about. Only the frame's part is drawn. */
export interface RotatedPage {
  deg: number
  frame: TrimBox
}

// iPad Safari's largest canvas, in pixels, with a little to spare.
const MAX_CANVAS = 16_000_000

/** Draws `img` onto `canvas` as a `width` × `height` page, in device pixels.
 * A rotated page near its own edges can reach past them, so its canvas may be
 * larger: returns the margin it added on each side. */
export function drawPage(
  canvas: HTMLCanvasElement,
  img: ImageBitmap,
  width: number,
  height: number,
  rotated: RotatedPage | null,
): { x: number; y: number } {
  const context = canvas.getContext('2d')
  if (!context) throw new Error('no canvas')
  if (!rotated) {
    canvas.width = width
    canvas.height = height
    context.imageSmoothingQuality = 'high'
    context.drawImage(img, 0, 0, width, height)
    return { x: 0, y: 0 }
  }
  const room = roomForRotation(rotated.frame, rotated.deg, width / height)
  const x = Math.ceil(Math.max(0, -room.left, room.right - 1) * width)
  const y = Math.ceil(Math.max(0, -room.top, room.bottom - 1) * height)
  canvas.width = width + 2 * x
  canvas.height = height + 2 * y
  context.imageSmoothingQuality = 'high'
  if (!isWebKit) {
    paintRotated(context, img, rotated, width, height, x, y)
    return { x, y }
  }
  // Safari shrinks a page well but rotates it softly when it does both at
  // once (about 80% as sharp as a straight page), so there it's rotated at
  // its own size first, then shrunk (over 90%).
  const roomWidth = (room.right - room.left) * img.width
  const roomHeight = (room.bottom - room.top) * img.height
  const scale = Math.min(1, Math.sqrt(MAX_CANVAS / (roomWidth * roomHeight)))
  const full = document.createElement('canvas')
  full.width = Math.ceil(roomWidth * scale)
  full.height = Math.ceil(roomHeight * scale)
  const large = full.getContext('2d')
  if (!large) throw new Error('no canvas')
  large.imageSmoothingQuality = 'high'
  const pageWidth = img.width * scale
  const pageHeight = img.height * scale
  paintRotated(
    large,
    img,
    rotated,
    pageWidth,
    pageHeight,
    -room.left * pageWidth,
    -room.top * pageHeight,
  )
  context.drawImage(
    full,
    x + room.left * width,
    y + room.top * height,
    (full.width / pageWidth) * width,
    (full.height / pageHeight) * height,
  )
  // Its memory back at once: iPad Safari caps what all canvases may hold.
  full.width = full.height = 0
  return { x, y }
}

/** The frame's part of a `width` × `height` page at (left, top), rotated. */
function paintRotated(
  context: CanvasRenderingContext2D,
  img: ImageBitmap,
  { deg, frame }: RotatedPage,
  width: number,
  height: number,
  left: number,
  top: number,
) {
  const about = rotationAbout(frame, deg)
  if (!about) return
  context.translate(left + about.x * width, top + about.y * height)
  context.rotate((deg * Math.PI) / 180)
  context.translate(-about.x * width, -about.y * height)
  context.beginPath()
  context.rect(
    frame.left * width,
    frame.top * height,
    (frame.right - frame.left) * width,
    (frame.bottom - frame.top) * height,
  )
  context.clip()
  context.drawImage(img, 0, 0, width, height)
}
