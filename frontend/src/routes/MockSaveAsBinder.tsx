import { useState, type KeyboardEvent } from 'react'
import { IconX } from '@tabler/icons-react'
import { Modal } from '../components/Modal'
import { filterChipClass } from '../lib/filterChips'
import { filterChipEntries, mockFilterTone, type FilterState } from './mockLibraryFilters'
import { counted } from '../lib/localeFormat'

// "Save as binder" (option C of the first binders artifact): a link at the
// end of a piece library's filter-chip row, shown whenever a search or a
// filter is on. It opens this small window: a name, and what gets saved —
// the search and filters as read-only chips (sort isn't part of it; a new
// smart binder just starts on the view's sort).
export function SaveAsBinderWindow({
  open,
  search,
  filters,
  count,
  onClose,
  onSave,
}: {
  open: boolean
  search: string
  filters: FilterState
  count: number
  onClose: () => void
  onSave: (name: string) => void
}) {
  const [name, setName] = useState('')
  const chip = 'rounded-full border px-3 py-1 text-xs font-medium'
  function save() {
    if (name.trim()) onSave(name.trim())
  }
  function onKeyDown(event: KeyboardEvent) {
    if (event.key === 'Enter' && (event.shiftKey || event.target instanceof HTMLInputElement)) {
      event.preventDefault()
      save()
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
            onClick={save}
            disabled={!name.trim()}
            className="cursor-pointer rounded-md bg-accent-fill px-4 py-2 font-display font-medium text-white hover:bg-accent-fill/90 disabled:opacity-50"
          >
            Save
          </button>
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
            Saved search • {counted(count, 'piece')}
          </h3>
          <div className="flex flex-wrap gap-1.5">
            {search.trim() && (
              <span className={`${chip} ${filterChipClass('catalog', false)}`}>
                “{search.trim()}”
              </span>
            )}
            {filterChipEntries(filters).map((e) => {
              const excluded = e.state === 'exclude'
              return (
                <span
                  key={e.field + (e.value ?? '')}
                  className={`${chip} ${filterChipClass(mockFilterTone(e.field), excluded)}`}
                >
                  {excluded ? `Not ${e.label}` : e.label}
                </span>
              )
            })}
          </div>
          <p className="text-sm text-ink-muted italic">
            A smart binder: pieces that match later appear in it on their own.
          </p>
        </section>
      </div>
    </Modal>
  )
}
