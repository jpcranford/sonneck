import { createPortal } from 'react-dom'
import {
  Fragment,
  forwardRef,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentType,
  type ReactNode,
  type TouchEvent,
} from 'react'
import { IconDotsVertical } from '@tabler/icons-react'
import { useShortcutBlocker } from '../lib/shortcuts'

export interface ContextMenuItem {
  label: string
  /** Drawn at 16px left of the label, in the label's color. A menu where any
   * item has one keeps an icon-wide space on the others, so labels line up. */
  icon?: ComponentType<{ size?: number; className?: string }>
  onSelect: () => void
  destructive?: boolean
  /** Renders as a faint, non-clickable row — a permission the viewer
   * doesn't hold, same "can't act on it, so don't let it look actionable"
   * treatment every other permission-gated control in this app uses. */
  disabled?: boolean
  /** Shown as the row's own title/tooltip when disabled — explains why. */
  disabledReason?: string
}

export interface ContextMenuHandle {
  /** Opens the menu anchored at a viewport point — for a caller that wants
   * its own custom-positioned trigger instead of the built-in "⋯" button
   * (e.g. one anchored to an inner element, not the whole wrapped area). */
  open: (x: number, y: number) => void
}

interface ContextMenuProps {
  items: ContextMenuItem[]
  children: ReactNode
  /** Suppresses the built-in "⋯" button when a caller supplies its own
   * custom-positioned trigger via the forwarded ref instead. */
  hideTriggerButton?: boolean
  /** Custom content above the items, followed by a divider — e.g. the
   * piece menu's practice status strip. Gets `close` to dismiss the menu
   * once it has acted, the way choosing an item does. */
  header?: (close: () => void) => ReactNode
}

// A long press holds for this long before it counts, matching the rough
// duration iOS/Android themselves use for their own long-press gestures —
// short enough to feel responsive, long enough not to fire on an ordinary
// tap-and-release.
const LONG_PRESS_MS = 500
// A touch that drifts more than this many px before LONG_PRESS_MS elapses
// is a scroll/drag, not a long-press — cancel the pending timer rather than
// opening the menu out from under a finger that's clearly scrolling.
const LONG_PRESS_MOVE_CANCEL_PX = 10

// Only one menu is ever open: opening one closes the last. An open menu
// otherwise closes on a mousedown elsewhere, which a long press on a phone
// never produces (only a tap does), so long-pressing a second row used to
// leave both menus up.
let closeOpenMenu: (() => void) | null = null

/**
 * Wraps children with a context menu — built once here so every place the
 * app needs one (piece cards, book rows, ...) shares the same popup
 * rendering, viewport-clamped positioning, dismiss-on-Escape, and
 * dismiss-on-outside-click behavior instead of each usage reimplementing
 * it. Three triggers by default: right-click (desktop), a long-press
 * (touch — implemented as a real touchstart/touchmove/touchend timer here,
 * not by relying on the browser mapping long-press to the `contextmenu`
 * event, which not every mobile browser does), and an always-visible "⋯"
 * button. Right-click and long-press always work anywhere on `children`;
 * the visible button can instead be a caller-owned custom-positioned
 * trigger via `hideTriggerButton` + the forwarded ref, or omitted
 * entirely when long-press is meant to be the only touch affordance (see
 * PieceGridCard — no thumbnail-anchored button at all, since a
 * permanently-visible "⋯" reads as clutter on the grid's already-dense
 * card).
 */
export const ContextMenu = forwardRef<ContextMenuHandle, ContextMenuProps>(function ContextMenu(
  { items, children, hideTriggerButton, header },
  ref,
) {
  const [position, setPosition] = useState<{ x: number; y: number } | null>(null)
  // Nothing to show (every item hidden for lack of permission, say): no
  // menu on right-click or long press, and no ⋯ button — the browser's own
  // right-click menu shows instead.
  const empty = items.length === 0 && !header
  const withIcons = items.some((item) => item.icon)
  // Page shortcuts pause while the menu is open (lib/shortcuts.ts).
  useShortcutBlocker(position !== null)
  const menuRef = useRef<HTMLDivElement>(null)
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const touchStartRef = useRef<{ x: number; y: number } | null>(null)
  // A long-press that fires while the finger is still down still gets a
  // trailing synthetic `click` once it lifts — without this, that click
  // would fall through to whatever's under the finger (e.g. a card's own
  // navigate-on-click) right after the menu opens.
  const suppressNextClickRef = useRef(false)
  // Whether the pointer that last went down here was a finger — a drag
  // that starts from a touch is iOS lifting the link/image to drag it (see
  // the wrapper below), which a mouse drag isn't.
  const touchPointerRef = useRef(false)

  useImperativeHandle(ref, () => ({
    open: (x, y) => setPosition({ x, y }),
  }))

  function clearLongPressTimer() {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current)
      longPressTimerRef.current = null
    }
  }

  function onTouchStart(event: TouchEvent) {
    if (empty) return
    const touch = event.touches[0]
    touchStartRef.current = { x: touch.clientX, y: touch.clientY }
    clearLongPressTimer()
    longPressTimerRef.current = setTimeout(() => {
      suppressNextClickRef.current = true
      setPosition({ x: touch.clientX, y: touch.clientY })
      navigator.vibrate?.(10)
    }, LONG_PRESS_MS)
  }

  function onTouchMove(event: TouchEvent) {
    if (!touchStartRef.current || !longPressTimerRef.current) return
    const touch = event.touches[0]
    const dx = touch.clientX - touchStartRef.current.x
    const dy = touch.clientY - touchStartRef.current.y
    if (Math.hypot(dx, dy) > LONG_PRESS_MOVE_CANCEL_PX) clearLongPressTimer()
  }

  useEffect(() => {
    if (!position) return

    const close = () => setPosition(null)
    closeOpenMenu?.()
    closeOpenMenu = close
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close()
    }
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', onKeyDown)
    document.addEventListener('scroll', close, true)
    return () => {
      if (closeOpenMenu === close) closeOpenMenu = null
      document.removeEventListener('mousedown', close)
      document.removeEventListener('keydown', onKeyDown)
      document.removeEventListener('scroll', close, true)
    }
  }, [position])

  // Clamps the menu back on-screen after it mounts, when the anchor point
  // (a right-click near a screen edge, or a trigger button that sits near a
  // card's own edge — closer to the viewport edge on narrow screens) would
  // otherwise render it partially or fully off-viewport. Runs after layout
  // but before paint, so there's no visible jump.
  useLayoutEffect(() => {
    if (!position || !menuRef.current) return
    const margin = 8
    const rect = menuRef.current.getBoundingClientRect()
    const clampedX = Math.min(position.x, window.innerWidth - rect.width - margin)
    const clampedY = Math.min(position.y, window.innerHeight - rect.height - margin)
    menuRef.current.style.left = `${Math.max(margin, clampedX)}px`
    menuRef.current.style.top = `${Math.max(margin, clampedY)}px`
  }, [position])

  return (
    <>
      {/* On touch screens, holding a finger down here opens the menu, so it
          mustn't also start selecting text, pop iOS's link preview, or let
          iOS lift the card's link or image to drag it (Safari's drag and
          drop, since iOS 15) — the lift takes over the touch and closes
          the menu. Each is off for touch only: a mouse can still select
          text and drag a card's link out (to a new tab, say). The lift is
          stopped twice over: `-webkit-user-drag: none` on links and images
          (it doesn't inherit, so each gets it), and a cancelled dragstart
          for any drag a touch begins. */}
      <div
        className="relative [-webkit-touch-callout:none] pointer-coarse:select-none pointer-coarse:[&_a]:[-webkit-user-drag:none] pointer-coarse:[&_img]:[-webkit-user-drag:none]"
        // While the menu is open, the row or card inside keeps its hover look
        // (index.css's hover variant).
        data-menu-open={position ? '' : undefined}
        onPointerDown={(event) => {
          touchPointerRef.current = event.pointerType === 'touch'
        }}
        onDragStart={(event) => {
          if (touchPointerRef.current) event.preventDefault()
        }}
        onContextMenu={(event) => {
          if (empty) return
          event.preventDefault()
          setPosition({ x: event.clientX, y: event.clientY })
        }}
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={clearLongPressTimer}
        onTouchCancel={clearLongPressTimer}
        onClickCapture={(event) => {
          if (!suppressNextClickRef.current) return
          suppressNextClickRef.current = false
          event.preventDefault()
          event.stopPropagation()
        }}
      >
        {children}
        {!hideTriggerButton && !empty && (
          <button
            type="button"
            aria-label="More actions"
            onClick={(event) => {
              const rect = event.currentTarget.getBoundingClientRect()
              setPosition({ x: rect.right, y: rect.bottom })
            }}
            className="absolute top-2 right-2 z-10 flex size-7 items-center justify-center rounded-md bg-paper-raised/90 text-ink-soft shadow-sm hover:text-ink"
          >
            <IconDotsVertical size={16} />
          </button>
        )}
      </div>
      {/* Drawn at the end of the page (a portal), so no ancestor's
          clipping, mask or transform can cut it off or move it — a menu
          inside a shelf row whose edges fade (a CSS mask) was clipped by
          it. Its events still bubble through this component as before. */}
      {position &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            className="fixed z-50 w-max max-w-[calc(100vw-16px)] min-w-40 rounded-lg border border-border bg-paper-raised py-1 shadow-lg"
            style={{ top: position.y, left: position.x }}
            onMouseDown={(event) => event.stopPropagation()}
          >
            {header && (
              <>
                {header(() => setPosition(null))}
                {items.length > 0 && <div className="my-1 h-px bg-border" />}
              </>
            )}
            {items.map((item, index) => {
              const Icon = item.icon
              // A destructive last item (Delete, Remove) is set apart by a
              // line, when anything comes before it.
              const setApart = item.destructive && index > 0 && index === items.length - 1
              return (
                <Fragment key={item.label}>
                  {setApart && <div className="my-1 h-px bg-border" />}
                  <button
                    role="menuitem"
                    disabled={item.disabled}
                    title={item.disabled ? item.disabledReason : undefined}
                    onClick={() => {
                      item.onSelect()
                      setPosition(null)
                    }}
                    className={`flex w-full items-center gap-2.5 px-3 py-1.5 text-left text-sm ${
                      item.disabled
                        ? 'cursor-not-allowed text-ink-soft/50'
                        : `hover:bg-paper-hover ${item.destructive ? 'text-danger' : 'text-ink'}`
                    }`}
                  >
                    {Icon ? (
                      <Icon size={16} className="shrink-0" />
                    ) : (
                      withIcons && <span aria-hidden="true" className="size-4 shrink-0" />
                    )}
                    {item.label}
                  </button>
                </Fragment>
              )
            })}
          </div>,
          document.body,
        )}
    </>
  )
})
