import { useEffect, useRef, useSyncExternalStore } from 'react'
import { isAnyModalOpen } from '../components/Modal'
import { isMultilineField } from './multilineField'

// The app's keyboard shortcuts — one document listener (installShortcuts,
// main.tsx) and a registry pages add to with useShortcuts, so every
// shortcut follows the same rules and the shortcut help
// (components/ShortcutHelp.tsx) can list what's live on the current page.
//
// A shortcut fires only with no ⌘/Ctrl/Alt held (the sidebar's number
// keys are the exception: they take Option/Alt, so a plain digit never
// leaves the page), not on a held key's
// repeats, never while typing in a field, and never while something sits
// on top of the page: a window (Modal), or anything holding
// useShortcutBlocker (the page viewer, drawers, open menus).
//
// `/` and `?` open the shortcut help when held for HOLD_MS; it closes when
// the key is let go. A quick tap of `/` (released sooner) runs the page's
// '/' shortcut instead (jump to search).

export interface Shortcut {
  /** The key as typed: a lowercase letter, a digit, or '/'. A letter never
   * matches with Shift held. */
  key: string
  /** What it does, for the shortcut help. */
  label: string
  run: () => void
  /** False when the viewer can't do this (no permission, nothing to act
   * on): pressing it does nothing, like the matching faded button, and the
   * shortcut help leaves it off. */
  enabled?: boolean
}

/** A row the shortcut help lists for reference only — an edit window's
 * keys, or the Sheet Viewer's page turns, which they handle themselves.
 * `keys` is one combo (joined with "+"), or a pair like ← → (joined with
 * nothing); `or` adds other keys that do the same, each its own combo,
 * shown after a faint "/". */
export interface ReferenceRow {
  keys: string[]
  label: string
  or?: string[][]
}

/** A group of reference rows under its own heading, listed before or
 * after the page's own shortcuts. */
export interface ShortcutSection {
  title: string
  rows: ReferenceRow[]
  before?: boolean
}

export interface ShortcutOptions {
  /** The page's name in the shortcut help ("Piece Details"). */
  title?: string
  /** The sidebar's number keys, pressed with Option (Alt elsewhere) — the
   * help folds them into one line. */
  sidebar?: boolean
  /** App-wide keys (full screen): listed at the foot of the help, beside
   * the sidebar line, not under the page's title. A page's own use of the
   * same key still wins over it. */
  global?: boolean
  /** Keys listed for reference under their own heading. */
  reference?: { title: string; rows: ReferenceRow[] }
  /** More reference groups, before or after the page's own shortcuts (the
   * Sheet Viewer's page turns first, its undo and exit keys last). */
  sections?: ShortcutSection[]
  /** A wider card, for rows with several keys each. */
  wide?: boolean
}

/** ⌘ on Apple devices (iPadOS reports itself as a Mac), Ctrl elsewhere —
 * for listing a shortcut that takes either. */
export const COMMAND_KEY =
  typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.userAgent) ? '⌘' : 'Ctrl'

/** ⌥ on Apple devices, Alt elsewhere — the sidebar keys' modifier. */
export const OPTION_KEY =
  typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.userAgent) ? '⌥' : 'Alt'

export const HOLD_MS = 1000
/** The "Keep holding" pill waits this long into a hold of / — a tap of /
 * is a shortcut (search), so a quick tap never flashes it. A ? hold shows
 * it at once. */
export const PILL_DELAY_MS = 100

/** Each edit window's own keys, for its page's `reference`. */
export const EDIT_PIECE_KEYS: ReferenceRow[] = [
  { keys: ['Enter'], label: 'Save' },
  { keys: ['Shift', 'Enter'], label: 'Save & close' },
  { keys: ['←', '→'], label: 'Previous / next piece' },
  { keys: ['Esc'], label: 'Close' },
]
export const EDIT_WINDOW_KEYS: ReferenceRow[] = [
  { keys: ['Shift', 'Enter'], label: 'Save' },
  { keys: ['Esc'], label: 'Close' },
]

interface Registration {
  shortcuts: Shortcut[]
  options: ShortcutOptions
}
interface Entry {
  id: number
  current: () => Registration
}

let entries: Entry[] = []
let nextId = 0
let blockers = 0

/** What's registered now, oldest first (the app-wide ones, then the page's). */
export function shortcutRegistrations(): Registration[] {
  return entries.map((entry) => entry.current())
}

function find(key: string, sidebar = false): Shortcut | undefined {
  // The latest registration wins — a page's own over the app-wide ones.
  return [...entries]
    .reverse()
    .map((entry) => entry.current())
    .filter((r) => !!r.options.sidebar === sidebar)
    .flatMap((r) => r.shortcuts)
    .find((s) => s.key === key)
}

/** The digit of an Option+1–9 press (Alt elsewhere), by the physical key:
 * on a Mac, Option turns the typed character into a symbol (⌥1 is ¡). */
function sidebarDigit(event: KeyboardEvent): string | null {
  if (!event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return null
  return /^Digit([1-9])$/.exec(event.code)?.[1] ?? null
}

/** Registers `shortcuts` while the calling component is mounted. Pass a
 * fresh list every render; the latest one is always the one used. */
export function useShortcuts(shortcuts: Shortcut[], options: ShortcutOptions = {}) {
  const ref = useRef<Registration>({ shortcuts, options })
  useEffect(() => {
    ref.current = { shortcuts, options }
  })
  useEffect(() => {
    const entry: Entry = { id: nextId++, current: () => ref.current }
    entries.push(entry)
    return () => {
      entries = entries.filter((e) => e.id !== entry.id)
    }
  }, [])
}

/** Pauses page shortcuts (and the shortcut help) while `active` — for
 * things that open over the page without being a Modal. */
export function useShortcutBlocker(active: boolean) {
  useEffect(() => {
    if (!active) return
    blockers++
    return () => {
      blockers--
    }
  }, [active])
}

// The hold: which key is down, since when, and whether the help is showing.
export interface Hold {
  key: '/' | '?'
  shown: boolean
}
let hold: Hold | null = null
let holdStartedAt = 0
let holdTimer: number | undefined
const holdListeners = new Set<() => void>()

function setHold(next: Hold | null) {
  hold = next
  holdListeners.forEach((listener) => listener())
}

/** The current hold of / or ?, for the shortcut help to draw. */
export function useShortcutHold(): Hold | null {
  return useSyncExternalStore(
    (listener) => {
      holdListeners.add(listener)
      return () => holdListeners.delete(listener)
    },
    () => hold,
  )
}

/** The library pages' Filters key: it opens the filter drawer, and pressed
 * again while the drawer is open, closes it (hooks/useEscapeToClose.ts). */
export const FILTERS_KEY = 'g'

/** Whether a keydown is `key` pressed the way a page shortcut is: alone (no
 * modifier, not held down) and not while typing in a field. For a panel that
 * pauses page shortcuts but answers its own key (the filter drawers' G). */
export function isPlainKeyPress(event: KeyboardEvent, key: string): boolean {
  return (
    !event.ctrlKey &&
    !event.metaKey &&
    !event.altKey &&
    !event.shiftKey &&
    !event.repeat &&
    !isTypingTarget(event.target) &&
    event.key.toLowerCase() === key
  )
}

export function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  if (isMultilineField(target) || target.tagName === 'SELECT') return true
  if (target.tagName !== 'INPUT') return false
  const type = (target as HTMLInputElement).type
  return type !== 'checkbox' && type !== 'radio'
}

/** Whether a window, menu, drawer or other overlay is open — anything
 * that takes Esc for itself (lib/fullscreen.ts asks, so Esc closes it
 * before leaving full screen). */
export function isOverlayOpen(): boolean {
  return blockers > 0 || isAnyModalOpen()
}

function blocked(event: KeyboardEvent): boolean {
  return (
    event.ctrlKey ||
    event.metaKey ||
    event.altKey ||
    isTypingTarget(event.target) ||
    blockers > 0 ||
    isAnyModalOpen()
  )
}

function run(shortcut: Shortcut | undefined, event: KeyboardEvent): void {
  if (!shortcut) return
  event.preventDefault()
  if (shortcut.enabled !== false) shortcut.run()
}

function endHold(): number {
  window.clearTimeout(holdTimer)
  const held = performance.now() - holdStartedAt
  if (hold) setHold(null)
  return held
}

export function installShortcuts() {
  document.addEventListener('keydown', (event) => {
    if (event.defaultPrevented) return
    const digit = sidebarDigit(event)
    if (digit) {
      if (event.repeat || isTypingTarget(event.target) || blockers > 0 || isAnyModalOpen()) return
      run(find(digit, true), event)
      return
    }
    if (blocked(event)) return
    if (event.key === '/' || event.key === '?') {
      // Claimed even on a page without search, so Firefox's quick find
      // never opens over the app.
      event.preventDefault()
      if (event.repeat || hold) return
      const key = event.key
      holdStartedAt = performance.now()
      setHold({ key, shown: false })
      holdTimer = window.setTimeout(() => setHold({ key, shown: true }), HOLD_MS)
      return
    }
    if (event.repeat || event.shiftKey) return
    run(find(event.key.toLowerCase()), event)
  })
  document.addEventListener('keyup', (event) => {
    if (!hold) return
    // Letting go of Shift ends a ? hold too.
    if (event.key !== '/' && event.key !== '?' && !(event.key === 'Shift' && hold.key === '?'))
      return
    const wasSlash = hold.key === '/'
    const held = endHold()
    if (wasSlash && event.key === '/' && held < HOLD_MS) run(find('/'), event)
  })
  window.addEventListener('blur', () => endHold())
}
