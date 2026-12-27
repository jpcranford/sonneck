import { useRef, useState, type KeyboardEvent } from 'react'
import { IconCheck, IconChevronDown } from '@tabler/icons-react'
import { InheritedNote } from './InheritedNote'
import { useShortcutBlocker } from '../lib/shortcuts'

// A single value from a small fixed option list (Sheet Type, Practice
// Status) — same custom-styled trigger/panel treatment as TagComboBox for
// visual consistency (a bare native <select> renders with the browser/OS's
// own chrome, which doesn't match the rest of this form — a deliberate
// choice, not cosmetic-only), but no pill: picking a value just sets it in
// place, since there's only ever one and nothing to remove/re-add.
//
// description/placeholder/placeholderDescription/onClear (Public Domain
// Badge feature, design artifact phase 1) are all new, optional — every
// existing caller (Sheet Type, Practice Status) passes none of them and is
// unaffected. description renders under a row in the open menu, and under
// the trigger once that row is the effective value. placeholder/
// placeholderDescription stand in for "nothing picked here, but this is
// what's currently in effect anyway" (a live-calculated default, or a
// book-inherited one), styled the same faded way the bare '—' placeholder
// already was. onClear renders a small text link beside the label, shown
// only once a value is actually set, resetting back to that placeholder.
//
// The open list follows the app's one dropdown look (picked from a
// side-by-side): the row under the pointer or arrow keys is paper-hover,
// and the chosen row keeps ink text with a green check on the right — green
// means "chosen", never "pointed at". Long lists scroll (max-h-64).
//
// Compact use (an Admin/User Settings control, a merge picker inside a
// dialog): no label (ariaLabel names it instead), size="sm" for the
// smaller trigger, className sizes the whole field. With `fitOptions` it
// sizes itself instead, to its longest option (so a translation never
// clips one).
export function SingleSelect({
  label,
  ariaLabel,
  size = 'md',
  className = '',
  options,
  value,
  onChange,
  bookValue,
  onCopy,
  placeholder,
  placeholderDescription,
  onClear,
  clearLabel = 'Clear',
  fitOptions = false,
}: {
  label?: string
  ariaLabel?: string
  size?: 'md' | 'sm'
  className?: string
  options: { value: string; label: string; description?: string }[]
  value: string
  onChange: (next: string) => void
  bookValue?: string
  onCopy?: () => void
  placeholder?: string
  placeholderDescription?: string
  onClear?: () => void
  clearLabel?: string
  /** Size the field to its longest option rather than through className. */
  fitOptions?: boolean
}) {
  const [open, setOpen] = useState(false)
  // Page shortcuts pause while it's open, and full screen's Esc leaves it be.
  useShortcutBlocker(open)
  const triggerRef = useRef<HTMLButtonElement>(null)
  // Which option row ArrowUp/Down move between and Enter would pick — set
  // to the currently selected option (or 0) whenever the menu opens, same
  // "start somewhere sensible" convention as TagComboBox's own
  // highlightedIndex, just seeded from the current value instead of
  // always 0 since there's always exactly one already-selected option here
  // (TagComboBox has no equivalent "current value" to seed from).
  const [highlightedIndex, setHighlightedIndex] = useState(0)
  const selected = options.find((opt) => opt.value === value)

  function openMenu() {
    const currentIndex = options.findIndex((opt) => opt.value === value)
    setHighlightedIndex(currentIndex >= 0 ? currentIndex : 0)
    setOpen(true)
  }

  function selectOption(opt: { value: string; label: string }) {
    onChange(opt.value)
    setOpen(false)
  }

  // ArrowUp/Down opens the (closed) menu seeded at the current value, or
  // cycles the highlighted row (wrapping both ends) when already open;
  // Enter/Space picks whichever row is highlighted. Mirrors TagComboBox's
  // handleKeyDown, adapted for a fixed option list with no text input to
  // type into.
  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    // Esc closes the open list and stops there: the window around the field
    // would otherwise take it too, and close with what was typed in it.
    if (event.key === 'Escape' && open) {
      event.preventDefault()
      event.stopPropagation()
      setOpen(false)
      return
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      if (!open) openMenu()
      else setHighlightedIndex((i) => (i + 1) % options.length)
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      if (!open) openMenu()
      else setHighlightedIndex((i) => (i - 1 + options.length) % options.length)
    } else if ((event.key === 'Enter' && !event.shiftKey) || event.key === ' ') {
      // Shift+Enter excluded — see TagComboBox's matching comment: it's
      // this app's form-save shortcut, even from a field with an open
      // dropdown.
      if (open) {
        event.preventDefault()
        const opt = options[highlightedIndex]
        if (opt) selectOption(opt)
      }
      // Closed: let the native click-on-Enter/Space behavior open it via
      // the button's own onClick below — no preventDefault needed.
    }
  }

  // The description shown under the (closed) trigger — the selected
  // option's own if something's really picked, else the placeholder's
  // (e.g. "Calculated automatically…"), else nothing at all for a plain
  // field like Sheet Type that never passes either.
  const currentDescription = selected?.description ?? (!value ? placeholderDescription : undefined)

  return (
    <div className={`flex flex-col gap-1 ${fitOptions ? 'w-max' : ''} ${className}`}>
      {(label || onClear) && (
        <div className="flex items-center justify-between gap-2">
          {/* Clicking the label focuses the trigger, as a native select's
              label does — not linked with htmlFor, which would click the
              button and open the menu. */}
          {label && (
            <label onClick={() => triggerRef.current?.focus()} className="text-sm text-ink-soft">
              {label}
            </label>
          )}
          {onClear && value && (
            <button
              type="button"
              onClick={() => onChange('')}
              className="cursor-pointer text-xs text-ink-soft underline decoration-dotted underline-offset-2 hover:text-accent"
            >
              {clearLabel}
            </button>
          )}
        </div>
      )}
      <div className="relative">
        <button
          ref={triggerRef}
          type="button"
          onClick={(event) => {
            // Safari doesn't focus a button on a click, and the list's keys
            // and closing both go by its focus.
            event.currentTarget.focus()
            if (open) setOpen(false)
            else openMenu()
          }}
          onKeyDown={handleKeyDown}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          aria-label={label ? undefined : ariaLabel}
          aria-haspopup="listbox"
          aria-expanded={open}
          className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-md border border-border bg-paper-raised text-left text-ink focus:outline focus:outline-2 focus:outline-accent focus:outline-offset-2 ${
            size === 'sm' ? 'px-2.5 py-1.5 text-sm' : 'px-3 py-2'
          }`}
        >
          <span className={value ? '' : 'text-ink-placeholder'}>
            {selected?.label ?? placeholder ?? '—'}
          </span>
          {/* Solid pre-blend, not opacity — overlapping icon strokes would re-blend unevenly under real translucency. */}
          <IconChevronDown size={16} className="text-ink-faint" />
        </button>
        {/* fitOptions: an invisible copy of every option, laid out like a
            menu row (its padding, the gap and the check), sets the width. */}
        {fitOptions &&
          options.map((o) => (
            <span
              key={o.value}
              aria-hidden="true"
              className="invisible flex h-0 items-start gap-2 overflow-hidden border-x border-transparent px-3 whitespace-nowrap"
            >
              {o.label}
              <span className="w-3.5 shrink-0" />
            </span>
          ))}
        {open && (
          <div className="absolute z-10 mt-1 max-h-64 w-full overflow-y-auto rounded-md border border-border bg-paper-raised py-1 shadow-lg">
            {options.map((opt, index) => (
              <button
                key={opt.value}
                // Keeps the arrow-key row in view once the list scrolls.
                ref={
                  index === highlightedIndex
                    ? (el) => el?.scrollIntoView({ block: 'nearest' })
                    : undefined
                }
                type="button"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => selectOption(opt)}
                className={`flex w-full cursor-pointer items-start gap-2 px-3 py-2 text-left text-ink hover:bg-paper-hover ${
                  index === highlightedIndex ? 'bg-paper-hover' : ''
                }`}
              >
                <span className="min-w-0 flex-1">
                  <span className="block text-sm">{opt.label}</span>
                  {opt.description && (
                    <span className="mt-0.5 block text-xs text-ink-soft">{opt.description}</span>
                  )}
                </span>
                {opt.value === value && (
                  <IconCheck size={14} stroke={2.5} className="mt-[3px] shrink-0 text-accent" />
                )}
              </button>
            ))}
          </div>
        )}
      </div>
      {!open && currentDescription && <p className="text-xs text-ink-soft">{currentDescription}</p>}
      {!value && bookValue && onCopy && <InheritedNote bookValue={bookValue} onCopy={onCopy} />}
    </div>
  )
}
