// Shared by the real Book Upload Wizard "Name each piece" step and its
// mockup — pure DOM logic, not a component, same "shared not duplicated"
// reasoning as pieceSplitLogic.ts/textCase.ts. Grows a <textarea> standing
// in for a single-line text input (Title/Composer/Arranger) tall enough to
// show its full value instead of clipping/scrolling horizontally like a
// plain <input> would. Resetting height to 'auto' first is required —
// scrollHeight only shrinks correctly (e.g. after deleting text) if the
// element isn't already holding it open at its previous height.
//
// One textarea at a time, from its own typing (onChange). Never from a
// ref callback or anything else that runs for every row of a long list:
// each call resets a height and then reads one, which makes the browser
// lay out the whole page right there, so n rows cost n full layouts of a
// page that grows with n. On the Titles step of a 200-piece book that
// froze Safari outright (60 rows took 36 seconds to first show). For many
// at once, autosizeTextareas below does it in one layout.
export function autosizeTextarea(el: HTMLTextAreaElement | null) {
  if (!el) return
  el.style.height = 'auto'
  el.style.height = `${el.scrollHeight}px`
}

// Sizes many textareas with one layout: every height reset first, then
// every height read, then every height written.
export function autosizeTextareas(els: Iterable<HTMLTextAreaElement>) {
  const list = [...els]
  for (const el of list) el.style.height = 'auto'
  const heights = list.map((el) => el.scrollHeight)
  list.forEach((el, i) => {
    el.style.height = `${heights[i]}px`
  })
}

// These fields are semantically single-line values (a title, a composer
// name) — Enter should behave like it does in a plain <input> (submit the
// form) rather than a textarea's own default (insert a newline), which
// would silently embed a literal "\n" into saved data.
export function preventTextareaNewline(event: {
  key: string
  preventDefault: () => void
  currentTarget: HTMLTextAreaElement
}) {
  if (event.key !== 'Enter') return
  event.preventDefault()
  event.currentTarget.form?.requestSubmit()
}
