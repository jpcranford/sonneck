// "Vater unser (Our Father)" -> ["Vater unser (Our ", "Father)"], so what
// follows a title can be kept on the line of its last word when it wraps.
export function splitLastWord(text: string): [start: string, lastWord: string] {
  const trimmed = text.trimEnd()
  const at = trimmed.search(/\S+$/)
  return at < 0 ? ['', ''] : [trimmed.slice(0, at), trimmed.slice(at)]
}
