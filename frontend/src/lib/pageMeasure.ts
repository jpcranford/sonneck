// Finds how far a sheet-music page is tilted and how large its staves are
// printed, from its staff lines (Even Out Pages' automatic buttons, in the
// Sheet Viewer and its mockup). A 100ppi page thumbnail is enough: against
// the same pages at 150ppi the tilt came out within 0.05° and the staff size
// within 2%, and both were checked against each line traced across the page.
//
// The tilt: average the ink along lines slanted by a trial angle; when the
// angle is the staves' own, every staff line falls into one row and the
// averages jump sharply from row to row. The size: on that leveled profile,
// five evenly spaced lines stand out from the gaps between them.

export interface PageMeasure {
  /** Degrees; positive when the staves run down to the right. */
  tilt: number
  /** The space between two staff lines, as a share of the page's height. */
  space: number
  /** The first staff's top line at the page's middle, once leveled, as a
   * share of the page's height. */
  staffTop: number
}

/** The largest tilt looked for, either way, in degrees. */
const REACH = 5
const STRIPS = 100
// The least a staff's lines stand out from the gaps between them (of 255).
const STAFF_MIN = 6

const at = (p: Float64Array, y: number) => {
  const k = Math.floor(y)
  if (k < 0 || k + 1 >= p.length) return 0
  const f = y - k
  return p[k] * (1 - f) + p[k + 1] * f
}

/** The page's middle averaged into upright strips, and their centers. */
function strips(ink: Uint8Array, width: number, height: number) {
  const left = width * 0.08
  const span = width * 0.84
  const columns: Float64Array[] = []
  const centers: number[] = []
  for (let i = 0; i < STRIPS; i++) {
    const a = Math.floor(left + (span * i) / STRIPS)
    const b = Math.max(a + 1, Math.floor(left + (span * (i + 1)) / STRIPS))
    const col = new Float64Array(height)
    for (let y = 0; y < height; y++) {
      let t = 0
      for (let x = a, o = y * width; x < b; x++) t += ink[o + x]
      col[y] = t / (b - a)
    }
    columns.push(col)
    centers.push((a + b - 1) / 2)
  }
  return { columns, centers }
}

function blur(v: Float64Array) {
  const o = new Float64Array(v.length)
  for (let i = 0; i < v.length; i++)
    o[i] = (v[Math.max(0, i - 1)] + 2 * v[i] + v[Math.min(v.length - 1, i + 1)]) / 4
  return o
}

/** A column at four rows a pixel (Catmull–Rom). Reading between pixel rows
 * blurs a little, which made exactly 0° (no reading between rows) win over
 * the real tilt; on this finer grid it doesn't. */
function finer(v: Float64Array) {
  const n = v.length
  const o = new Float64Array(n * 4)
  for (let i = 0; i < n; i++) {
    const a = v[Math.max(0, i - 1)]
    const b = v[i]
    const c = v[Math.min(n - 1, i + 1)]
    const d = v[Math.min(n - 1, i + 2)]
    for (let k = 0; k < 4; k++) {
      const t = k / 4
      o[i * 4 + k] =
        b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)))
    }
  }
  return o
}

/** Each row's average ink along lines slanted by `tilt` degrees; `rows` is
 * how many rows of the columns make a pixel. */
function profile(
  columns: Float64Array[],
  centers: number[],
  middle: number,
  tilt: number,
  rows = 1,
) {
  const h = columns[0].length
  const out = new Float64Array(h)
  const slope = Math.tan((tilt * Math.PI) / 180) * rows
  columns.forEach((col, i) => {
    const d = (centers[i] - middle) * slope
    const k = Math.floor(d)
    const f = d - k
    const end = Math.min(h, h - k - 1)
    for (let y = Math.max(0, -k); y < end; y++) out[y] += col[y + k] * (1 - f) + col[y + k + 1] * f
  })
  for (let y = 0; y < h; y++) out[y] /= columns.length
  return out
}

/** How sharply the averages jump from row to row, one pixel either way. */
function sharpness(p: Float64Array, rows = 1) {
  let t = 0
  const end = Math.floor(p.length * 0.95) - rows
  for (let y = Math.floor(p.length * 0.05) + rows; y < end; y++) {
    const d = p[y + rows] - p[y - rows]
    t += d * d
  }
  return t
}

/** How far a line at `y` stands out from halfway to its neighbors. */
const standsOut = (p: Float64Array, y: number, s: number) =>
  at(p, y) - (at(p, y - s / 2) + at(p, y + s / 2)) / 2

/** How well five lines from `y`, `s` apart, match a staff: held back by the
 * weakest of them. 0 when any barely shows. */
function staffMatch(p: Float64Array, y: number, s: number) {
  let least = Infinity
  let sum = 0
  for (let k = 0; k < 5; k++) {
    const v = standsOut(p, y + k * s, s)
    if (v < STAFF_MIN / 2) return 0
    least = Math.min(least, v)
    sum += v
  }
  return Math.min(least * 2, sum / 5)
}

/** The spacing of a staff's five lines, from each line's own middle. */
function lineSpacing(p: Float64Array, top: number, s: number) {
  const ys: number[] = []
  for (let k = 0; k < 5; k++) {
    const c = top + k * s
    const base = Math.min(at(p, c - s / 2), at(p, c + s / 2))
    let w = 0
    let wy = 0
    for (let d = -s * 0.35; d <= s * 0.35; d += 0.1) {
      const v = Math.max(0, at(p, c + d) - base) ** 2
      w += v
      wy += v * (c + d)
    }
    ys.push(w ? wy / w : c)
  }
  // The best straight fit through the five.
  return (-2 * ys[0] - ys[1] + ys[3] + 2 * ys[4]) / 10
}

/** Measures a page from its ink (0 is paper, 255 black). Null when it has no
 * clear staves: a cover, a blank page, text. */
export function measurePage(ink: Uint8Array, width: number, height: number): PageMeasure | null {
  const { columns, centers } = strips(ink, width, height)
  const middle = width / 2

  // The tilt: every tenth of a degree, then closer and closer around the best.
  const soft = columns.map((c) => blur(blur(c)))
  let tilt = 0
  let best = -1
  for (let i = -REACH * 10; i <= REACH * 10; i++) {
    const v = sharpness(profile(soft, centers, middle, i / 10))
    if (v > best) [tilt, best] = [i / 10, v]
  }
  const fine = soft.map(finer)
  const score = (a: number) => sharpness(profile(fine, centers, middle, a, 4), 4)
  best = score(tilt)
  for (let step = 0.05; step > 0.002; step /= 2)
    for (const a of [tilt - step, tilt + step]) {
      const v = score(a)
      if (v > best) [tilt, best] = [a, v]
    }

  // The staves, on the leveled page.
  const p = profile(columns, centers, middle, tilt)
  const ppi = Math.max(width, height) / 11
  const hits: { y: number; s: number; v: number }[] = []
  for (let s = ppi * 0.03; s < ppi * 0.16; s *= 1.01)
    for (let y = height * 0.02; y + 4 * s < height * 0.98; y += 0.5) {
      const v = staffMatch(p, y, s)
      if (v > STAFF_MIN) hits.push({ y, s, v })
    }
  hits.sort((a, b) => b.v - a.v)
  const staves: { y: number; s: number; v: number }[] = []
  for (const hit of hits) {
    if (
      staves.some((g) => hit.y < g.y + 4 * g.s + g.s * 0.6 && hit.y + 4 * hit.s > g.y - g.s * 0.6)
    )
      continue
    let { y, s, v } = hit
    for (let step = 0.005; step > 0.0005; step /= 2)
      for (const [ny, ns] of [
        [y, s * (1 + step)],
        [y, s * (1 - step)],
        [y + step * 40, s],
        [y - step * 40, s],
      ]) {
        const nv = staffMatch(p, ny, ns)
        if (nv > v) [y, s, v] = [ny, ns, nv]
      }
    // A sixth line, evenly spaced: guitar tablature, not a staff. It still
    // holds its place, so its other five lines aren't taken for one.
    const sixth = Math.max(standsOut(p, y - s, s), standsOut(p, y + 5 * s, s))
    staves.push({ y, s, v: sixth > v * 0.6 ? 0 : v })
  }
  const clearest = Math.max(0, ...staves.map((g) => g.v))
  const found = staves
    .filter((g) => g.v > clearest * 0.3)
    .map((g) => ({ y: g.y, s: lineSpacing(p, g.y, g.s) }))
  const group = commonSize(found.map((g) => g.s))
  // Two staves at least, half of them one size: less is a cover's pattern
  // or a page of text.
  if (found.length < 2 || group.count < found.length / 2) return null
  return {
    tilt,
    space: group.size / height,
    staffTop: Math.min(...found.map((g) => g.y)) / height,
  }
}

/** The size most of these share (within 3%, or `within`): the middle one of
 * that group, and how many are in it. */
export function commonSize(sizes: readonly number[], within = 0.03) {
  const near = (a: number) => sizes.filter((b) => Math.abs(b / a - 1) < within)
  let group: number[] = []
  for (const a of sizes) {
    const g = near(a)
    if (g.length > group.length) group = g
  }
  group = [...group].sort((a, b) => a - b)
  return { size: group[Math.floor(group.length / 2)] ?? 0, count: group.length }
}

/** A page's image as ink (0 is paper, 255 black), by its address, in the
 * browser. */
export async function pageInk(url: string) {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`Couldn't load the page (${response.status})`)
  const image = await createImageBitmap(await response.blob())
  const { width, height } = image
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) throw new Error("Couldn't read the page")
  context.drawImage(image, 0, 0)
  image.close()
  const { data } = context.getImageData(0, 0, width, height)
  // iPad Safari caps what all canvases may hold.
  canvas.width = canvas.height = 0
  const ink = new Uint8Array(width * height)
  for (let i = 0, o = 0; i < ink.length; i++, o += 4)
    ink[i] = 255 - (data[o] * 0.299 + data[o + 1] * 0.587 + data[o + 2] * 0.114)
  return { ink, width, height }
}

/** Measures a page's image by its address, in the browser. */
export async function measurePageImage(url: string): Promise<PageMeasure | null> {
  const { ink, width, height } = await pageInk(url)
  return measurePage(ink, width, height)
}
