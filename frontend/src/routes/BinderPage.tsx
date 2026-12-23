import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  IconArrowLeft,
  IconCircleMinus,
  IconEditFilled,
  IconPinned,
  IconPinnedFilled,
  IconTrash,
} from '@tabler/icons-react'
import {
  deleteBinder,
  getBinder,
  getBinderStandings,
  setBinderPieceState,
  listBinders,
  markBinderOpened,
  MAX_PINNED_BINDERS,
  pinOrder,
  setBinderPins,
  setBinderSort,
  type Binder,
} from '../api/binders'
import { getPieceFacets } from '../api/pieces'
import { ApiError } from '../api/client'
import { PieceBrowseView } from '../components/PieceBrowseView'
import { EditBinderModal } from '../components/EditBinderModal'
import { ReplacePinModal } from '../components/ReplacePinModal'
import { BinderIcon, SmartBinderIcon } from '../components/BinderIcons'
import { HitArea } from '../components/HitArea'
import { EmptyState } from '../components/EmptyState'
import { confirmAction, showAlert } from '../lib/dialogs'
import { PHONE_BUTTON, PHONE_SQUARE_BUTTON } from '../lib/detailsToolbar'
import { filterChipClass } from '../lib/filterChips'
import { parseSavedQuery } from '../lib/savedQuery'
import { addedText, refreshAfterBinderChange } from '../lib/binderPieceState'
import { savedSearchChips } from '../lib/savedSearchChips'
import { pieceFilterApiParams } from '../lib/pieceFilterState'
import { CONTENT_MAX_W } from '../lib/layout'
import { hasPermission, useAuth } from '../lib/AuthContext'

// Binder Details (/binders/:id), from the Binder Details mockup
// (/mockup/binder-details): the details pages' toolbar, then layout E — the
// title on the page, the summary line (S2, led by the binder's kind: the
// count, the saved search as read-only chips, how many are individually
// added or hidden), a rule — then the Library's own view narrowed to the
// binder (binderId), its search, Filters, Sort and grid/list row in the page.
// Narrowing here is for this visit only; the sort is kept on the binder.
export function BinderPage() {
  const { id } = useParams()
  const binderId = Number(id)
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const {
    data: binder,
    isLoading,
    error,
  } = useQuery({
    queryKey: ['binder', binderId],
    queryFn: () => getBinder(binderId),
    enabled: Number.isFinite(binderId),
  })
  const { data: binders } = useQuery({ queryKey: ['binders'], queryFn: () => listBinders() })
  const [editOpen, setEditOpen] = useState(false)
  const [editOpens, setEditOpens] = useState(0)
  const [replacing, setReplacing] = useState(false)
  const canCreate = hasPermission(useAuth(), 'create')
  // Remove from <binder> (a piece's menu here): the toast offers Undo for 6
  // seconds, putting the piece back as it was (added, or found by the search).
  const [toast, setToast] = useState<{
    binderId: number
    pieceId: number
    was: 'added' | 'none'
    name: string
  } | null>(null)
  const toastTimer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(toastTimer.current), [])

  // Opening the page stamps the binder (the sidebar's order after the pins).
  useEffect(() => {
    if (!Number.isFinite(binderId)) return
    markBinderOpened(binderId)
      .then(() => queryClient.invalidateQueries({ queryKey: ['binders'] }))
      .catch(() => {})
  }, [binderId, queryClient])

  if (isLoading) {
    return <p className="p-8 text-center text-ink-soft">Loading…</p>
  }
  if (error || !binder) {
    return (
      <div className={`${CONTENT_MAX_W} flex flex-1 flex-col gap-6 p-6 md:px-8`}>
        <BackLink />
        <EmptyState
          title="Binder not found"
          detail={error instanceof ApiError ? error.message : 'It may have been deleted.'}
        />
      </div>
    )
  }

  const pinned = binder.pinPosition !== null
  const pins = pinOrder(binders ?? [])

  async function togglePin() {
    if (!binder) return
    let next: number[]
    if (pinned) next = pins.filter((x) => x !== binder.id)
    else if (pins.length >= MAX_PINNED_BINDERS) {
      // Past the limit, you pick which pin this one replaces.
      setReplacing(true)
      return
    } else next = [...pins, binder.id]
    try {
      await setBinderPins(next)
      queryClient.invalidateQueries({ queryKey: ['binders'] })
      queryClient.invalidateQueries({ queryKey: ['binder'] })
    } catch (e) {
      showAlert(e instanceof ApiError ? e.message : 'Couldn’t change the pin.')
    }
  }

  async function removeFromBinder(pieceId: number) {
    if (!binder) return
    const wasAdded = binder.added.includes(pieceId)
    try {
      // Taken back if being added was its only way in; hidden if anything
      // would still bring it in (the search, or a book the binder holds).
      let state: 'none' | 'hidden' = 'none'
      if (binder.savedQuery !== null || binder.books.length > 0) {
        const standing = (await getBinderStandings(pieceId)).find((x) => x.binderId === binder.id)
        if (standing?.matches || standing?.viaBook) state = 'hidden'
      }
      await setBinderPieceState(binder.id, pieceId, state)
      refreshAfterBinderChange(queryClient)
      setToast({
        binderId: binder.id,
        pieceId,
        was: wasAdded ? 'added' : 'none',
        name: binder.name,
      })
      window.clearTimeout(toastTimer.current)
      toastTimer.current = window.setTimeout(() => setToast(null), 6000)
    } catch (e) {
      showAlert(e instanceof ApiError ? e.message : 'Couldn’t remove the piece.')
    }
  }

  async function undoRemove() {
    if (!toast) return
    const { binderId: undoBinder, pieceId, was } = toast
    setToast(null)
    window.clearTimeout(toastTimer.current)
    try {
      await setBinderPieceState(undoBinder, pieceId, was)
      refreshAfterBinderChange(queryClient)
    } catch (e) {
      showAlert(e instanceof ApiError ? e.message : 'Couldn’t put the piece back.')
    }
  }

  async function handleDelete() {
    if (!binder) return
    const ok = await confirmAction({
      title: `Delete "${binder.name}"?`,
      message: 'Its pieces stay in your library. This can’t be undone.',
      confirmLabel: 'Delete binder',
    })
    if (!ok) return
    try {
      await deleteBinder(binder.id)
      setEditOpen(false)
      queryClient.invalidateQueries({ queryKey: ['binders'] })
      queryClient.removeQueries({ queryKey: ['binder', binder.id] })
      navigate('/binders')
    } catch (e) {
      showAlert(e instanceof ApiError ? e.message : 'Couldn’t delete the binder.')
    }
  }

  function openEdit() {
    setEditOpens((n) => n + 1)
    setEditOpen(true)
  }

  const header = (
    <>
      {/* The details pages' toolbar (Piece, Book, Person and Setlist
          Details): Back at the left; Delete, a divider, Pin and a labeled
          Edit Binder at the right. */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-4 touch:gap-y-5">
        <BackLink />
        <div className="ml-auto flex shrink-0 items-stretch gap-2.5 touch:gap-3">
          <button
            type="button"
            onClick={() => void handleDelete()}
            aria-label="Delete Binder"
            title="Delete Binder"
            className={`relative flex w-[38px] cursor-pointer items-center justify-center rounded-md border border-border bg-paper-raised text-danger hover:border-danger ${PHONE_SQUARE_BUTTON}`}
          >
            <HitArea />
            <IconTrash size={16} />
          </button>
          <span aria-hidden="true" className="h-6 w-px self-center bg-border" />
          <button
            type="button"
            onClick={() => void togglePin()}
            aria-label={pinned ? 'Unpin' : 'Pin to top'}
            aria-pressed={pinned}
            title={pinned ? 'Unpin from the top of the sidebar' : 'Pin to the top of the sidebar'}
            className={`relative flex w-[38px] cursor-pointer items-center justify-center rounded-md border border-border bg-paper-raised text-ink hover:border-accent ${PHONE_SQUARE_BUTTON}`}
          >
            <HitArea />
            {pinned ? <IconPinnedFilled size={16} /> : <IconPinned size={16} />}
          </button>
          <button
            type="button"
            onClick={openEdit}
            aria-label="Edit Binder"
            title="Edit Binder"
            className={`relative flex cursor-pointer items-center justify-center gap-2 rounded-md border border-border bg-paper-raised px-4 py-2 font-display font-medium text-sm whitespace-nowrap text-ink hover:border-accent max-[360px]:w-11 max-[360px]:px-0 ${PHONE_BUTTON}`}
          >
            <HitArea />
            <IconEditFilled size={16} />
            <span className="max-[360px]:hidden">Edit Binder</span>
          </button>
        </div>
      </div>
      <BinderTitle binder={binder} />
    </>
  )

  return (
    <>
      <PieceBrowseView
        key={binder.id}
        filters={{ binderId: binder.id }}
        searchPlaceholder="Search this binder…"
        backLabel={binder.name}
        viewKey="binder"
        detailsWidth
        gridCardSize="compact"
        header={header}
        toolbarInline
        // Once the title scrolls away (E of
        // https://claude.ai/artifact/MoNLXB71oevDTUUQ4TZ73m): the binder's kind,
        // name and count over the stuck toolbar, with Pin and Edit Binder.
        stuckHeader={
          <>
            {binder.savedQuery !== null ? (
              <SmartBinderIcon size={16} className="shrink-0 text-ink-soft" />
            ) : (
              <BinderIcon size={16} className="shrink-0 text-ink-soft" />
            )}
            <span className="min-w-0 truncate font-display text-base font-medium text-ink">
              {binder.name}
            </span>
            <span className="shrink-0 text-sm text-ink-soft">
              • {binder.pieceCount} {binder.pieceCount === 1 ? 'piece' : 'pieces'}
            </span>
            <span className="ml-auto flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={() => void togglePin()}
                aria-label={pinned ? 'Unpin' : 'Pin to top'}
                aria-pressed={pinned}
                title={
                  pinned ? 'Unpin from the top of the sidebar' : 'Pin to the top of the sidebar'
                }
                className="relative flex size-8 cursor-pointer items-center justify-center rounded-md border border-border bg-paper-raised text-ink hover:border-accent"
              >
                <HitArea />
                {pinned ? <IconPinnedFilled size={15} /> : <IconPinned size={15} />}
              </button>
              <button
                type="button"
                onClick={openEdit}
                aria-label="Edit Binder"
                title="Edit Binder"
                className="relative flex size-8 cursor-pointer items-center justify-center rounded-md border border-border bg-paper-raised text-ink hover:border-accent"
              >
                <HitArea />
                <IconEditFilled size={15} />
              </button>
            </span>
          </>
        }
        ofTotal={binder.pieceCount}
        initialSort={{ field: binder.sortField, direction: binder.sortDir }}
        onSortChange={({ field, direction }) => {
          setBinderSort(binder.id, field, direction)
            .then(() => queryClient.invalidateQueries({ queryKey: ['binders'] }))
            .catch(() => {})
        }}
        extraShortcuts={[
          { key: 'e', label: 'Edit Binder', run: openEdit },
          { key: 'p', label: 'Toggle pin', run: () => void togglePin() },
        ]}
        empty={
          binder.savedQuery !== null
            ? {
                title: 'Nothing matches yet',
                detail: 'Pieces matching this binder’s search appear here on their own.',
              }
            : {
                title: 'Nothing in this binder yet',
                detail: 'Add pieces from any piece’s menu, or from Piece Details.',
              }
        }
        noMatchNoun="pieces in this binder"
        pieceMenuItems={(piece) => [
          {
            label: `Remove from ${binder.name}`,
            icon: IconCircleMinus,
            onSelect: () => void removeFromBinder(piece.id),
          },
        ]}
      />
      <EditBinderModal
        key={`edit-${binder.id}-${editOpens}`}
        open={editOpen}
        binder={binder}
        onClose={() => setEditOpen(false)}
        onDelete={() => void handleDelete()}
      />
      {toast && (
        // Dark in both themes, as the app's toasts are.
        <div
          role="status"
          className="fixed bottom-6 left-1/2 z-50 flex -translate-x-1/2 items-center gap-3 rounded-md bg-scrim px-4 py-2.5 text-sm text-white shadow-lg"
        >
          Removed from {toast.name}
          {/* Putting an added piece back is adding it, which needs `create`. */}
          {(toast.was === 'none' || canCreate) && (
            <button
              type="button"
              onClick={() => void undoRemove()}
              className="cursor-pointer font-semibold underline underline-offset-2"
            >
              Undo
            </button>
          )}
        </div>
      )}
      <ReplacePinModal
        binder={replacing ? binder : null}
        binders={binders ?? []}
        onClose={() => setReplacing(false)}
      />
    </>
  )
}

function BackLink() {
  return (
    <Link
      to="/binders"
      className="relative inline-flex min-h-9.5 w-fit items-center gap-1.5 text-sm whitespace-nowrap text-ink-soft hover:text-ink"
    >
      <HitArea />
      <IconArrowLeft size={24} />
      Back to Binders
    </Link>
  )
}

// Layout E's title block, with S2's summary line, led by the binder's kind
// (its icon and name): the count, then (a smart
// binder) the saved search as read-only chips — solid outlines, no ×, which
// is what says they can't be removed here — and how many pieces are
// individually added or hidden. A manual binder shows only its count.
function BinderTitle({ binder }: { binder: Binder }) {
  const smart = binder.savedQuery !== null
  const Icon = smart ? SmartBinderIcon : BinderIcon
  const { query, filters } = parseSavedQuery(binder.savedQuery)
  const params = { query: query || undefined, ...pieceFilterApiParams(filters) }
  // Names for the chips (your tags, sheet types…), from counts over the
  // binder's own search, which always list the values it selects.
  const { data: facets } = useQuery({
    queryKey: ['pieceFacets', params],
    queryFn: () => getPieceFacets(params),
    enabled: smart,
  })
  const chips = savedSearchChips(filters, facets)
  const chip = 'rounded-full border px-3 py-1 text-xs font-medium'
  const count = `${binder.pieceCount} ${binder.pieceCount === 1 ? 'piece' : 'pieces'}`
  return (
    <div className="flex flex-col gap-1.5 pt-1 pb-2">
      <h1 className="min-w-0 font-display text-3xl font-medium break-words text-ink">
        {binder.name}
      </h1>
      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1.5 text-sm text-ink-soft">
        {/* The kind leads the line (A of
            https://claude.ai/artifact/5JNNjZxnu2sfXJDJXDtTV8): its icon and
            name, then what's in it. */}
        <span className="flex items-center gap-1.5">
          <Icon size={15} className="shrink-0" />
          {smart ? 'Smart binder' : 'Manual binder'}
        </span>
        <span aria-hidden="true">•</span>
        <span>{count}</span>
        {smart && (
          <>
            <span aria-hidden="true">•</span>
            {query.trim() && (
              <span className={`${chip} ${filterChipClass('catalog', false)}`}>
                “{query.trim()}”
              </span>
            )}
            {chips.map((c) => (
              <span key={c.key} className={`${chip} ${filterChipClass(c.tone, c.excluded)}`}>
                {c.excluded ? `Not ${c.label}` : c.label}
              </span>
            ))}
            {!query.trim() && chips.length === 0 && <span className="italic">No search set</span>}
            {/* Books counted apart from pieces, never named. */}
            {addedText(binder.books.length, binder.added.length) && (
              <span className="text-xs">
                • {addedText(binder.books.length, binder.added.length)}
              </span>
            )}
            {binder.hidden.length > 0 && (
              <span className="text-xs">• {binder.hidden.length} hidden</span>
            )}
          </>
        )}
      </div>
    </div>
  )
}
