// What picking a Wikipedia result fills in on Edit Person, shared with its
// mockup.

type Field = 'bio' | 'birthYear' | 'deathYear'
export type PersonFill = Partial<Record<Field, string>>

const FIELDS: Field[] = ['bio', 'birthYear', 'deathYear']

// A bracket holding dates or a pronunciation. Wikipedia's plain text drops the
// audio and some of the phonetics but leaves their punctuation: "(; German:
// [ˈʃuːman]; 8 June 1810 – 29 July 1856)", "(, also US: ; née …", "( )".
function isDatesOrSound(inside: string): boolean {
  return /\b\d{3,4}\b|\[|^\s*(?:[;,:]|$)/.test(inside)
}

function closingBracket(text: string, open: number): number {
  let depth = 0
  for (let i = open; i < text.length; i++) {
    if (text[i] === '(') depth++
    else if (text[i] === ')' && --depth === 0) return i
  }
  return -1
}

/** A result's description as a biography: without the bracket of dates and
 *  pronunciation after the name, the years having fields of their own. Only
 *  up to the first sentence's verb, so "known for Fantasia (1940)" stays. */
export function bioFromDescription(description: string): string {
  const text = description.replace(/\s+/g, ' ').trim()
  let bio = ''
  let i = 0
  while (i < text.length && !/^ (?:was|is|were|are) /.test(text.slice(i, i + 6))) {
    const end = text[i] === '(' ? closingBracket(text, i) : i
    if (end === -1) break
    if (text[i] === '(' && isDatesOrSound(text.slice(i + 1, end))) bio = bio.trimEnd()
    else bio += text.slice(i, end + 1)
    i = end + 1
  }
  return bio + text.slice(i)
}

/** The fields to change: blank ones, and ones still holding what the last pick
 *  filled in (`lastFill`), so picking another result corrects a wrong first
 *  pick. Never one that was typed in or changed since. */
export function personAutofill(
  current: Record<Field, string>,
  lastFill: PersonFill,
  result: {
    description: string
    birthYear: number | string | null
    deathYear: number | string | null
  },
): PersonFill {
  const found: Record<Field, string> = {
    bio: bioFromDescription(result.description),
    birthYear: String(result.birthYear ?? ''),
    deathYear: String(result.deathYear ?? ''),
  }
  const fill: PersonFill = {}
  for (const field of FIELDS) {
    const free = current[field].trim() === '' || current[field] === lastFill[field]
    if (free && found[field] !== current[field].trim()) fill[field] = found[field]
  }
  return fill
}
