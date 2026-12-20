import { pieceFilterTone, type FilterChipTone } from './filterChips'
import { isAnyPages, pageRangeText } from './pageRange'
import type { PieceFilterState, TriState } from './pieceFilterState'

// The chips for a set of Filter Drawer filters, in the Library's order and
// colors: Edit Binder's saved-search chips (with ×) and Binder Details'
// read-only summary line. Names come from the facets (your tags, sheet
// types, instruments, keys); a value they don't list yet shows its id.

export interface SavedSearchChip {
  key: string
  field: keyof PieceFilterState
  /** The value within a multi-value filter (an id, or a status's name). */
  value?: string
  label: string
  excluded: boolean
  tone: FilterChipTone
}

/** Where chip names come from: the facets (their FacetCount lists), or the
 * plain lookup lists (keys, sheet types, instruments, your tags). */
export interface ChipNames {
  keys?: { id: number; name: string }[]
  instruments?: { id: number; name: string }[]
  sheetTypes?: { id: number; name: string }[]
  userTags?: { id: number; name: string }[]
}

export function savedSearchChips(
  f: PieceFilterState,
  facets: ChipNames | undefined,
): SavedSearchChip[] {
  const out: SavedSearchChip[] = []
  const flag = (field: keyof PieceFilterState, state: TriState, label: string) => {
    if (state !== 'neutral')
      out.push({
        key: field,
        field,
        label,
        excluded: state === 'exclude',
        tone: pieceFilterTone(field),
      })
  }
  flag('favorite', f.favorite, 'Favorites')
  flag('bookless', f.bookless, 'Bookless pieces')
  flag('hasImslpNumber', f.hasImslpNumber, 'Has IMSLP number')
  flag('hasAnnotations', f.hasAnnotations, 'Has annotations')
  if (!isAnyPages(f.pages))
    out.push({
      key: 'pages',
      field: 'pages',
      label: pageRangeText(f.pages),
      excluded: false,
      tone: pieceFilterTone('pages'),
    })
  const each = (
    field: 'keyId' | 'instrumentId' | 'sheetTypeId' | 'userTagId',
    list: { id: number; name: string }[] | undefined,
  ) => {
    for (const [id, state] of Object.entries(f[field])) {
      out.push({
        key: field + id,
        field,
        value: id,
        label: list?.find((v) => v.id === Number(id))?.name ?? id,
        excluded: state === 'exclude',
        tone: pieceFilterTone(field),
      })
    }
  }
  each('keyId', facets?.keys)
  each('instrumentId', facets?.instruments)
  each('sheetTypeId', facets?.sheetTypes)
  each('userTagId', facets?.userTags)
  for (const [status, state] of Object.entries(f.practiceStatus)) {
    out.push({
      key: 'practiceStatus' + status,
      field: 'practiceStatus',
      value: status,
      label: status,
      excluded: state === 'exclude',
      tone: pieceFilterTone('practiceStatus'),
    })
  }
  return out
}
