import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { IconX } from '@tabler/icons-react'
import { Modal } from './Modal'
import { BinderIcon, SmartBinderIcon } from './BinderIcons'
import { MAX_PINNED_BINDERS, setBinderPins, type Binder } from '../api/binders'
import { ApiError } from '../api/client'

// Pinning past the limit (the Binders library's card menu, Binder Details'
// pin): the sidebar holds five pins, so you pick which one this replaces. The
// new binder takes the replaced one's place in the order.
export function ReplacePinModal({
  binder,
  binders,
  onClose,
}: {
  /** The binder being pinned; null closes the window. */
  binder: Binder | null
  /** Every binder; the pinned ones are listed, in their order. */
  binders: Binder[]
  onClose: () => void
}) {
  const queryClient = useQueryClient()
  const [error, setError] = useState<string | null>(null)
  const pinned = binders
    .filter((b) => b.pinPosition !== null)
    .sort((a, b) => a.pinPosition! - b.pinPosition!)

  async function replace(oldId: number) {
    if (!binder) return
    setError(null)
    try {
      await setBinderPins(pinned.map((b) => (b.id === oldId ? binder.id : b.id)))
      queryClient.invalidateQueries({ queryKey: ['binders'] })
      queryClient.invalidateQueries({ queryKey: ['binder'] })
      onClose()
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Couldn't change the pins.")
    }
  }

  return (
    <Modal
      open={binder !== null}
      onClose={onClose}
      labelledBy="replace-pin-title"
      size="sm"
      header={
        <div className="flex items-start justify-between gap-4">
          <h2 id="replace-pin-title" className="font-display text-xl font-medium text-ink">
            Pin “{binder?.name}”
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
          <div className="flex justify-end">
            <button
              type="button"
              onClick={onClose}
              className="cursor-pointer rounded-md border border-border bg-paper-raised px-4 py-2 font-display font-medium text-ink hover:border-accent"
            >
              Cancel
            </button>
          </div>
        </div>
      }
    >
      <p className="mb-3 text-sm text-ink-soft">
        The sidebar holds {MAX_PINNED_BINDERS} pinned binders. Which one should this replace?
      </p>
      <div className="flex flex-col gap-1">
        {pinned.map((b) => {
          const Icon = b.savedQuery !== null ? SmartBinderIcon : BinderIcon
          return (
            <button
              key={b.id}
              type="button"
              onClick={() => void replace(b.id)}
              className="flex cursor-pointer items-center gap-2.5 rounded-md border border-border bg-paper-raised px-3 py-2.5 text-left hover:border-accent"
            >
              <Icon size={16} className="shrink-0 text-ink-soft" />
              <span className="min-w-0 flex-1 truncate font-display font-medium text-ink">
                {b.name}
              </span>
              <span className="text-sm text-ink-soft">Replace</span>
            </button>
          )
        })}
      </div>
    </Modal>
  )
}
