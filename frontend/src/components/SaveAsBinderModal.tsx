import { useState, type KeyboardEvent } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { IconX } from '@tabler/icons-react'
import { Modal } from './Modal'
import { createBinder, type Binder, type BinderSortDir, type BinderSortField } from '../api/binders'
import { ApiError } from '../api/client'
import { filterChipClass, type FilterChipTone } from '../lib/filterChips'
import { refreshAfterBinderChange } from '../lib/binderPieceState'
import { counted } from '../lib/localeFormat'

// Save as Binder (ported from /mockup/piece-library's MockSaveAsBinder;
// option C of the first binders artifact): opened from the end of the
// Library's filter-chip row whenever a search or filter is on. A name, and
// what gets saved — the search and filters as read-only chips. The sort
// isn't part of the search; the new smart binder starts on the view's sort.
export function SaveAsBinderModal({
  open,
  search,
  savedQuery,
  chips,
  count,
  sort,
  onClose,
  onSaved,
}: {
  open: boolean
  search: string
  /** The search and filters as the server stores them (lib/savedQuery). */
  savedQuery: string
  /** The filter chips as the Library shows them. */
  chips: { key: string; label: string; excluded: boolean; tone: FilterChipTone }[]
  count: number | undefined
  sort: { field: BinderSortField; dir: BinderSortDir }
  onClose: () => void
  onSaved: (binder: Binder) => void
}) {
  const queryClient = useQueryClient()
  const [name, setName] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const chip = 'rounded-full border px-3 py-1 text-xs font-medium'

  async function save() {
    if (!name.trim() || saving) return
    setSaving(true)
    setError(null)
    try {
      const saved = await createBinder({
        name: name.trim(),
        savedQuery,
        added: [],
        hidden: [],
        sortField: sort.field,
        sortDir: sort.dir,
      })
      queryClient.setQueryData(['binder', saved.id], saved)
      refreshAfterBinderChange(queryClient)
      onSaved(saved)
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Couldn’t save the binder.')
    } finally {
      setSaving(false)
    }
  }
  function onKeyDown(event: KeyboardEvent) {
    if (event.key === 'Enter' && (event.shiftKey || event.target instanceof HTMLInputElement)) {
      event.preventDefault()
      void save()
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      labelledBy="save-binder-title"
      size="sm"
      header={
        <div className="flex items-start justify-between gap-4">
          <h2 id="save-binder-title" className="font-display text-2xl font-medium text-ink">
            Save as binder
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
              disabled={!name.trim() || saving}
              className="cursor-pointer rounded-md bg-accent-fill px-4 py-2 font-display font-medium text-white hover:bg-accent-fill/90 disabled:opacity-50"
            >
              Save
            </button>
          </div>
        </div>
      }
    >
      <div onKeyDown={onKeyDown} className="flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <label htmlFor="f-save-binder-name" className="text-sm text-ink-soft">
            Name
          </label>
          <input
            id="f-save-binder-name"
            type="text"
            autoFocus
            value={name}
            onChange={(event) => setName(event.target.value)}
            className="w-full rounded-md border border-border bg-paper-raised px-3 py-2 text-ink"
          />
        </div>
        <section className="flex flex-col gap-2">
          <h3 className="text-xs font-semibold tracking-wide text-ink-soft uppercase">
            Saved search
            {count !== undefined && ` • ${counted(count, 'piece')}`}
          </h3>
          <div className="flex flex-wrap gap-1.5">
            {search.trim() && (
              <span className={`${chip} ${filterChipClass('catalog', false)}`}>
                “{search.trim()}”
              </span>
            )}
            {chips.map((c) => (
              <span key={c.key} className={`${chip} ${filterChipClass(c.tone, c.excluded)}`}>
                {c.excluded ? `Not ${c.label}` : c.label}
              </span>
            ))}
          </div>
          <p className="text-sm text-ink-muted italic">
            A smart binder: pieces that match later appear in it on their own.
          </p>
        </section>
      </div>
    </Modal>
  )
}
