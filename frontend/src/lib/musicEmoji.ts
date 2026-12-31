import { findAndReplace } from 'mdast-util-find-and-replace'
import type { Root, Text } from 'mdast'
import type { Plugin } from 'unified'

// Shortcode -> the literal Unicode character it stands for. Values are the
// Bravura Text subset's codepoints (see index.css's font-face comment and
// frontend/src/assets/fonts/bravura-text-subset.woff2) — this map is only
// ever the "first listed" codepoint per symbol, i.e. what actually gets
// inserted; a symbol's other SMuFL/Unicode codepoints (if it has one) are
// handled purely at the font level, not here.
//
// \uXXXX escapes throughout, deliberately, even for the three that have a
// normal printable form (♭/E/F) — most of these are Private Use Area
// codepoints with no visible glyph of their own outside this font, so a
// literal character here would be unverifiable (and effectively invisible)
// in a plain editor; escaping all of them keeps the table self-describing
// and consistent rather than mixing literal and escaped forms.
export const MUSIC_SHORTCODES: Record<string, string> = {
  piano: '\uE520',
  p: '\uE520',
  mezzo: '\uE521',
  m: '\uE521',
  forte: '\uE522',
  f: '\uE522',
  pianissimo: '\uE52B',
  pp: '\uE52B',
  mezzopiano: '\uE52C',
  mp: '\uE52C',
  mezzoforte: '\uE52D',
  mf: '\uE52D',
  fortissimo: '\uE52F',
  ff: '\uE52F',
  flat: '\u266D',
  b: '\u266D',
  natural: '\u266E',
  sharp: '\u266F',
  '#': '\u266F',
  doublesharp: '\uED63',
  '##': '\uED63',
  doubleflat: '\uED64',
  bb: '\uED64',
  dalsegno: '\uE045',
  ds: '\uE045',
  dacapo: '\uE046',
  dc: '\uE046',
  segno: '\uE047',
  coda: '\uE048',
  treble: '\uE050',
  alto: '\uE05C',
  bass: '\uE062',
  glasses: '\uEC62',
  look: '\uEC62',
  // Notes and rests: the American name, the British one, then a short one
  // (the letters tempo-mark fonts use, hence x for a sixteenth). Never a bare
  // number: ":16:" is part of a time such as 1:16:05.
  whole: '\uECA2',
  semibreve: '\uECA2',
  w: '\uECA2',
  half: '\uECA3',
  minim: '\uECA3',
  h: '\uECA3',
  quarter: '\uECA5',
  crotchet: '\uECA5',
  q: '\uECA5',
  eighth: '\uECA7',
  quaver: '\uECA7',
  e: '\uECA7',
  sixteenth: '\uECA9',
  semiquaver: '\uECA9',
  x: '\uECA9',
  dottedhalf: '\uF8D0',
  dottedminim: '\uF8D0',
  'h.': '\uF8D0',
  dottedquarter: '\uF8D1',
  dottedcrotchet: '\uF8D1',
  'q.': '\uF8D1',
  dottedeighth: '\uF8D2',
  dottedquaver: '\uF8D2',
  'e.': '\uF8D2',
  wholerest: '\uE4F4',
  semibreverest: '\uE4F4',
  wr: '\uE4F4',
  halfrest: '\uE4F5',
  minimrest: '\uE4F5',
  hr: '\uE4F5',
  quarterrest: '\uE4E5',
  crotchetrest: '\uE4E5',
  qr: '\uE4E5',
  eighthrest: '\uE4E6',
  quaverrest: '\uE4E6',
  er: '\uE4E6',
  sixteenthrest: '\uE4E7',
  semiquaverrest: '\uE4E7',
  xr: '\uE4E7',
  eighths: '\u266B',
  quavers: '\u266B',
  ee: '\u266B',
  sixteenths: '\u266C',
  semiquavers: '\u266C',
  xx: '\u266C',
}

// Longest-first purely so alternation never has to backtrack to find the
// right branch — the surrounding colons already make every branch's match
// unambiguous on their own, this is just a habit for regex alternation.
const shortcodePattern = new RegExp(
  `:(${Object.keys(MUSIC_SHORTCODES)
    .sort((a, b) => b.length - a.length)
    .map((code) => code.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('|')}):`,
  'g',
)

// Turns a `:shortcode:` into the plain Unicode character it stands for,
// wrapped in a `not-italic` span so the glyph never inherits an ancestor's
// italic styling (an `*emphasis*` run, or a page rendering the whole field
// itself in italics) — Bravura Text has no italic face of its own, so an
// inherited `font-style: italic` would otherwise synthesize a faux-slanted
// version of what's meant to be a precise musical symbol. The Bravura Text
// @font-face (index.css) is what actually renders that character as a
// music glyph, this plugin does no font/rendering work itself. Built on
// mdast-util-find-and-replace (already a transitive dependency via
// remark-breaks, added here as a direct one) rather than a hand-rolled
// unist-util-visit + node.value.replace pass, for the same reason a
// remark-gemoji-style plugin would: it only ever touches `text` mdast
// nodes, which already excludes code spans/blocks (those store their
// content as a plain string value, not child text nodes) — so someone
// showing ":flat:" as a literal example inside a code span is untouched.
// The replacement stays a `Text` node (never a raw HTML string — this file
// has no rehype-raw, deliberately, see MarkdownText.tsx) with mdast-to-hast's
// own `data.hName`/`data.hProperties` convention doing the actual wrapping,
// so no custom remark-rehype handler is needed just for this.
export const remarkMusicEmoji: Plugin<[], Root> = () => (tree) => {
  findAndReplace(tree, [
    shortcodePattern,
    (_match: string, code: string): Text => ({
      type: 'text',
      value: MUSIC_SHORTCODES[code],
      data: { hName: 'span', hProperties: { className: ['not-italic'] } },
    }),
  ])
}
