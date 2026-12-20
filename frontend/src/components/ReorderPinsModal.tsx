import { useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { IconGripVertical, IconX } from '@tabler/icons-react'
import { Modal } from './Modal'
import { BinderIcon, SmartBinderIcon } from './BinderIcons'
import { setBinderPins, type Binder } from '../api/binders'
import { ApiError } from '../api/client'

const ROW = 48

// Reorder Pinned… (the sidebar Binders section's ⋯, and the Binders
// library's Pinned heading): drag by the grip, as Edit Setlist's program; ×
// unpins; nothing changes until Save. The drag is captured on the list,
// which never moves, not on the row being dragged (CLAUDE.md's reorder
// gotcha). By touch only the grip starts a drag.
export function ReorderPinsModal({
  open,
  binders,
  onClose,
}: {
  open: boolean
  /** Every binder; the pinned ones are shown, in their order. */
  binders: Binder[]
  onClose: () => void
}) {
  const queryClient = useQueryClient()
  const [order, setOrder] = useState<number[]>(() =>
    binders
      .filter((b) => b.pinPosition !== null)
      .sort((a, b) => a.pinPosition! - b.pinPosition!)
      .map((b) => b.id),
  )
  const [dragging, setDragging] = useState<number | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const listRef = useRef<HTMLDivElement>(null)

  function startDrag(event: ReactPointerEvent, id: number) {
    event.preventDefault()
    listRef.current?.setPointerCapture(event.pointerId)
    setDragging(id)
  }
  function onMove(event: ReactPointerEvent) {
    if (dragging === null || !listRef.current) return
    const top = listRef.current.getBoundingClientRect().top
    const target = Math.max(0, Math.min(order.length - 1, Math.floor((event.clientY - top) / ROW)))
    const from = order.indexOf(dragging)
    if (from === target) return
    const next = [...order]
    next.splice(from, 1)
    next.splice(target, 0, dragging)
    setOrder(next)
  }
  async function save() {
    setSaving(true)
    setError(null)
    try {
      await setBinderPins(order)
      queryClient.invalidateQueries({ queryKey: ['binders'] })
      queryClient.invalidateQueries({ queryKey: ['binder'] })
      onClose()
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Couldn’t save the order.')
    } finally {
      setSaving(false)
    }
  }
  const byId = (id: number) => binders.find((b) => b.id === id)

  return (
    <Modal
      open={open}
      onClose={onClose}
      labelledBy="reorder-pins-title"
      size="sm"
      header={
        <div className="flex items-start justify-between gap-4">
          <h2 id="reorder-pins-title" className="font-display text-xl font-medium text-ink">
            Reorder Pinned Binders
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="mt-1 shrink-0 cursor-pointer text-ink-soft hover:text-accent"
          >
            <IconX size={22} />
          </button>
        </div>
      }
      footer={
        <div className="flex flex-col gap-2">
          {error && <p className="text-right text-sm text-danger">{error}</p>}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="cursor-pointer rounded-md border border-border bg-paper-raised px-4 py-2 font-display font-medium text-ink hover:border-accent"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => void save()}
              disabled={saving}
              className="cursor-pointer rounded-md bg-accent-fill px-4 py-2 font-display font-medium text-white hover:bg-accent-fill/90 disabled:opacity-50"
            >
              Save
            </button>
          </div>
        </div>
      }
    >
      <p className="mb-3 text-sm text-ink-soft">
        Pinned binders lead the sidebar’s Binders section in this order, up to 5.
      </p>
      {order.length === 0 ? (
        <p className="text-sm text-ink-muted italic">No pinned binders.</p>
      ) : (
        <div
          ref={listRef}
          onPointerMove={onMove}
          onPointerUp={() => setDragging(null)}
          onPointerCancel={() => setDragging(null)}
          onLostPointerCapture={() => setDragging(null)}
          className="flex flex-col"
        >
          {order.map((id) => {
            const b = byId(id)
            if (!b) return null
            const Icon = b.savedQuery !== null ? SmartBinderIcon : BinderIcon
            return (
              <div
                key={id}
                style={{ height: ROW }}
                className={`flex items-center gap-2.5 rounded-md border px-2 ${
                  dragging === id
                    ? 'border-accent bg-accent-soft'
                    : 'border-transparent hover:bg-paper-hover'
                }`}
              >
                <span
                  onPointerDown={(event) => startDrag(event, id)}
                  aria-label={`Drag ${b.name}`}
                  className="drag-handle flex h-full w-8 shrink-0 cursor-grab touch-none items-center justify-center text-ink-faint"
                >
                  <IconGripVertical size={18} />
                </span>
                <Icon size={16} className="shrink-0 text-ink-soft" />
                <span className="min-w-0 flex-1 truncate font-display font-medium text-ink">
                  {b.name}
                </span>
                <button
                  type="button"
                  onClick={() => setOrder((o) => o.filter((x) => x !== id))}
                  aria-label={`Unpin ${b.name}`}
                  className="flex size-8 cursor-pointer items-center justify-center text-ink-faint hover:text-ink"
                >
                  <IconX size={16} />
                </button>
              </div>
            )
          })}
        </div>
      )}
    </Modal>
  )
}
