// A person's initials for a portrait-less avatar: the first letters of the
// first and last words ("Johann Sebastian Bach" → "JB"), one letter for a
// one-word name ("Traditional" → "T"), "?" for none. Punctuation is dropped
// first, so "(Anonymous)" or "C. P. E. Bach" still read cleanly. Shared by
// the real avatars and the mockups (pure logic).
export function personInitials(name: string): string {
  const letters = name
    .replace(/[^\w\s.À-ɏ]/g, '')
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w.replace('.', '')[0])
    .filter(Boolean)
  if (letters.length === 0) return '?'
  if (letters.length === 1) return letters[0].toUpperCase()
  return (letters[0] + letters[letters.length - 1]).toUpperCase()
}
