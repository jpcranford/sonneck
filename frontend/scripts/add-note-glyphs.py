#!/usr/bin/env python3
"""Add the notes and rests to the Bravura Text subset fonts, in place.

The other symbols are subset from upstream Bravura Text and only padded
(pad-bravura-subset.py). These are drawn here instead, because they aren't
used the way upstream has them:

- Enlarged to SCALE, about the baseline. At upstream's size a half note's
  stem all but disappears in 14px text.
- The dotted notes are a note and an augmentation dot joined into one symbol,
  since a shortcode stands for a single character.
  They get codepoints of our own (U+F8D0-F8D2, which neither SMuFL nor
  Bravura uses).
- The standard note characters (U+2669-266C) are the same symbols, so one
  that's pasted in matches one that's typed as a code, in the PDFs too.

Everything already in the fonts is left exactly as it is. Running this again
redraws the same symbols, so it's safe after a change here, or after
re-subsetting and padding. Takes the full upstream font (BravuraText.otf from
github.com/steinbergmedia/bravura) and both copies the app ships. Needs
fonttools and brotli:

    brew install fonttools      (or a venv: pip install fonttools brotli)
    $(brew --prefix fonttools)/libexec/bin/python \\
      frontend/scripts/add-note-glyphs.py <BravuraText.otf> \\
      frontend/src/assets/fonts/bravura-text-subset.woff2 \\
      internal/setlistpdf/assets/fonts/BravuraText-subset.ttf
"""

import sys

from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.cu2quPen import Cu2QuPen
from fontTools.pens.t2CharStringPen import T2CharStringPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib import TTFont

SCALE = 1.5
PAD_EM = 0.08  # clear space each side, as pad-bravura-subset.py gives the rest
DOT_GAP_EM = 0.07  # between a note and its dot, before scaling
DOT = 0xECB7  # metAugmentationDot

# Codepoint in our fonts -> the upstream one it's drawn from, and whether it's
# dotted. The notes are SMuFL's metronome marks, made to stand in a line of
# text; the whole and half rests are the ones with a ledger line, which is
# what tells them apart away from a staff.
SYMBOLS = {
    0xECA2: (0xECA2, False),  # whole note
    0xECA3: (0xECA3, False),  # half
    0xECA5: (0xECA5, False),  # quarter
    0xECA7: (0xECA7, False),  # eighth
    0xECA9: (0xECA9, False),  # sixteenth
    0xF8D0: (0xECA3, True),  # dotted half
    0xF8D1: (0xECA5, True),  # dotted quarter
    0xF8D2: (0xECA7, True),  # dotted eighth
    0xE4F4: (0xE4F4, False),  # whole rest
    0xE4F5: (0xE4F5, False),  # half rest
    0xE4E5: (0xE4E5, False),  # quarter rest
    0xE4E6: (0xE4E6, False),  # eighth rest
    0xE4E7: (0xE4E7, False),  # sixteenth rest
    0x266B: (0x266B, False),  # beamed eighths
    0x266C: (0x266C, False),  # beamed sixteenths
}

# Another codepoint for a symbol above: the plain quarter and eighth notes.
ALIASES = {0x2669: 0xECA5, 0x266A: 0xECA7}


def ink(glyph_set, name):
    pen = BoundsPen(glyph_set)
    glyph_set[name].draw(pen)
    return pen.bounds


def parts(upstream, source, dotted):
    """The upstream glyphs that make up one symbol, each with its x offset."""
    cmap, glyphs = upstream.getBestCmap(), upstream.getGlyphSet()
    out = [(cmap[source], 0)]
    if dotted:
        gap = DOT_GAP_EM * upstream["head"].unitsPerEm
        out.append((cmap[DOT], ink(glyphs, cmap[source])[2] + gap - ink(glyphs, cmap[DOT])[0]))
    return out


def add_notes(path, upstream):
    font = TTFont(path)
    glyphs = upstream.getGlyphSet()
    k = SCALE * font["head"].unitsPerEm / upstream["head"].unitsPerEm
    pad = round(PAD_EM * font["head"].unitsPerEm)
    order = list(font.getGlyphOrder())

    for codepoint, (source, dotted) in SYMBOLS.items():
        name = f"uni{codepoint:04X}"
        pieces = parts(upstream, source, dotted)
        boxes = [(ink(glyphs, g), dx) for g, dx in pieces]
        left = min(b[0] + dx for b, dx in boxes) * k
        right = max(b[2] + dx for b, dx in boxes) * k
        advance = round(right - left) + 2 * pad

        def draw(pen):
            for g, dx in pieces:
                glyphs[g].draw(TransformPen(pen, (k, 0, 0, k, dx * k - left + pad, 0)))

        if "glyf" in font:
            pen = TTGlyphPen(None)
            # Bravura's outlines are cubic and run the other way round.
            draw(Cu2QuPen(pen, max_err=0.5, reverse_direction=True))
            glyph = pen.glyph()
            font["glyf"][name] = glyph
            glyph.recalcBounds(font["glyf"])
            left_bearing = glyph.xMin
        else:
            top = font["CFF "].cff[0]
            private = top.Private
            pen = T2CharStringPen(advance - private.nominalWidthX, None)
            draw(pen)
            char_string = pen.getCharString(private=private, globalSubrs=font["CFF "].cff.GlobalSubrs)
            strings = top.CharStrings
            if name in strings.charStrings:
                strings[name] = char_string
            else:
                strings.charStringsIndex.append(char_string)
                strings.charStrings[name] = len(strings.charStringsIndex) - 1
                top.charset.append(name)
            left_bearing = pad

        if name not in order:
            order.append(name)
        font["hmtx"][name] = (advance, left_bearing)
        for table in font["cmap"].tables:
            table.cmap[codepoint] = name
            for alias, target in ALIASES.items():
                if target == codepoint:
                    table.cmap[alias] = name

    font.setGlyphOrder(order)
    font.save(path)
    print(f"{path}: {len(SYMBOLS)} notes and rests at {SCALE}x")


if __name__ == "__main__":
    if len(sys.argv) < 3:
        sys.exit(__doc__)
    full = TTFont(sys.argv[1])
    for p in sys.argv[2:]:
        add_notes(p, full)
