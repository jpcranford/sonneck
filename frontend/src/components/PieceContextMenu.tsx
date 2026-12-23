import {
  IconCalendarPlus,
  IconFileMusic,
  IconHeart,
  IconHeartOff,
  IconPencil,
  IconPlaylistAdd,
  IconPlaylistX,
  IconTrash,
} from '@tabler/icons-react'
import { BinderPlusIcon } from './BinderIcons'
import { forwardRef, useRef, useState, type ReactNode } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { deletePiece, setPiecePracticeStatus, updatePiece } from '../api/pieces'
import { listPracticeStatuses } from '../api/lookups'
import { addToPracticeList, getPracticeList, removeFromPracticeList } from '../api/practiceList'
import { useToday } from '../hooks/useToday'
import { ApiError } from '../api/client'
import type { Piece } from '../api/types'
import { hasPermission, useAuth } from '../lib/AuthContext'
import { pieceToWriteRequest } from '../lib/pieceToWriteRequest'
import { ContextMenu, type ContextMenuHandle, type ContextMenuItem } from './ContextMenu'
import { EditPieceModal } from './EditPieceModal'
import { AddToSetlistPicker } from './AddToSetlistPicker'
import { AddToBinderPicker } from './AddToBinderPicker'
import { PracticeStatusStrip } from './PracticeStatusStrip'
import { confirmAction, showAlert } from '../lib/dialogs'

interface PieceContextMenuProps {
  piece: Piece
  children: ReactNode
  /** Passed through to ContextMenu — set when a caller supplies its own
   * custom-positioned trigger via this component's forwarded ref instead
   * (see PieceGridCard, which anchors its trigger to the thumbnail). */
  hideTriggerButton?: boolean
  /** Passed straight through to EditPieceModal — the ordered list a
   * caller wants "Edit Piece"'s footer nav arrows to cycle through
   * (whatever's currently on screen at the call site). Optional; omitting
   * it hides the nav control entirely. */
  siblingPieces?: Piece[]
  /** Adds "Open Piece Details" at the top of the items — for a card that
   * isn't itself a link to the piece (the Practice Dashboard's shelves).
   * The value is Piece Details' "Back to …" label. */
  openDetailsBackLabel?: string
  /** Called once "Add to Practice List" has saved — the Practice
   * Dashboard's nudge toward its drawer. */
  onAddedToPracticeList?: () => void
  /** Extra items after Add to Binder (Binder Details' Remove from
   * <binder>). */
  extraItems?: ContextMenuItem[]
}

// Shared right-click menu for piece cards (Library grid + list, Book
// Details, Person Details): the practice status strip on top (hidden
// without `practice`), then (the Practice Dashboard only) "Open Piece
// Details", a favorite toggle, "Add to Practice List" or
// "Remove from Practice List" (hidden without `practice`), "Add to Setlist"
// and "Add to Binder" (hidden without `create`), a caller's own extra items,
// "Edit Piece", and, at the end, a destructive
// "Delete Piece".
export const PieceContextMenu = forwardRef<ContextMenuHandle, PieceContextMenuProps>(
  function PieceContextMenu(
    {
      piece,
      children,
      hideTriggerButton,
      siblingPieces,
      openDetailsBackLabel,
      onAddedToPracticeList,
      extraItems,
    },
    ref,
  ) {
    const navigate = useNavigate()
    const [editOpen, setEditOpen] = useState(false)
    // Edit Piece is created the first time this card opens it, then kept
    // (so its close animation can play). Mounting one per card up front
    // put ~150 hidden windows on a full Library, each holding its lookup
    // lists (keys, people, tags…) as live queries the page never shows.
    const [editMounted, setEditMounted] = useState(false)
    const [pickerOpen, setPickerOpen] = useState(false)
    const [binderPickerOpen, setBinderPickerOpen] = useState(false)
    const cardRef = useRef<HTMLDivElement>(null)
    const queryClient = useQueryClient()
    const canEdit = hasPermission(useAuth(), 'edit')
    const canDelete = hasPermission(useAuth(), 'delete')
    // Hidden, not shown faint, without `create`: setlists are the one
    // thing that permission covers, so there's nothing to offer.
    const canCreate = hasPermission(useAuth(), 'create')
    // Hidden, not faded, without `practice` — the same call as the
    // Add to Setlist item above.
    const canPractice = hasPermission(useAuth(), 'practice')
    // One shared cache entry for every card on the page.
    const { data: practiceStatuses = [] } = useQuery({
      queryKey: ['practice-statuses'],
      queryFn: listPracticeStatuses,
      enabled: canPractice,
    })

    // The Sheet Viewer's Practice List: one shared cache entry for every
    // card (the same one Piece Details and the viewer use).
    const today = useToday()
    const { data: practiceList } = useQuery({
      queryKey: ['practice-list', today],
      queryFn: () => getPracticeList(today),
      enabled: canPractice,
    })
    const onPracticeList = !!practiceList?.some((e) => e.piece.id === piece.id)
    const practiceListMutation = useMutation({
      mutationFn: async (add: boolean) => {
        if (add) await addToPracticeList([piece.id])
        else await removeFromPracticeList(piece.id)
      },
      onSuccess: (_, add) => {
        queryClient.invalidateQueries({ queryKey: ['practice-list'] })
        if (add) onAddedToPracticeList?.()
      },
      onError: () => showAlert('Could not update your Practice List.'),
    })

    // Same full-replace PATCH pattern as PiecePage's own favorite toggle
    // (its keyboard-shortcut "F" and header heart button) — kept here as a
    // separate mutation rather than a shared hook since there's nowhere
    // else yet that both need it from outside a piece-details context.
    const favoriteMutation = useMutation({
      mutationFn: () =>
        updatePiece(piece.id, { ...pieceToWriteRequest(piece), favorite: !piece.favorite }),
      onSuccess: (updated) => {
        queryClient.setQueryData(['piece', piece.id], updated)
        queryClient.invalidateQueries({ queryKey: ['pieces'] })
        queryClient.invalidateQueries({ queryKey: ['pieceFacets'] })
      },
      onError: (error) => {
        showAlert(error instanceof ApiError ? error.message : 'Could not update this piece.')
      },
    })

    const practiceStatusMutation = useMutation({
      mutationFn: (status: string | null) => setPiecePracticeStatus(piece.id, status),
      onSuccess: (updated) => {
        queryClient.setQueryData(['piece', piece.id], updated)
        queryClient.invalidateQueries({ queryKey: ['pieces'] })
        queryClient.invalidateQueries({ queryKey: ['pieceFacets'] })
      },
      onError: (error) => {
        showAlert(error instanceof ApiError ? error.message : 'Could not set the practice status.')
      },
    })

    // Hard delete, no undo (CLAUDE.md > File handling) — confirm before
    // sending it, through the app's shared confirm dialog (lib/dialogs.ts).
    const deleteMutation = useMutation({
      mutationFn: () => deletePiece(piece.id),
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: ['pieces'] })
        queryClient.invalidateQueries({ queryKey: ['pieceFacets'] })
        queryClient.invalidateQueries({ queryKey: ['setlist-memberships'] })
        queryClient.invalidateQueries({ queryKey: ['setlist'] })
        queryClient.invalidateQueries({ queryKey: ['setlists'] })
      },
      onError: (error) => {
        showAlert(error instanceof ApiError ? error.message : 'Could not delete this piece.')
      },
    })

    return (
      // cardRef anchors AddToSetlistPicker's own portaled popup under the
      // card's bottom-right corner (see that component's own top comment
      // for why it's a portal, not plain CSS-relative positioning).
      <div ref={cardRef}>
        <ContextMenu
          ref={ref}
          hideTriggerButton={hideTriggerButton}
          header={
            canPractice && practiceStatuses.length > 0
              ? (close) => (
                  <PracticeStatusStrip
                    statuses={practiceStatuses}
                    current={piece.practiceStatus}
                    onChange={(status) => {
                      practiceStatusMutation.mutate(status)
                      close()
                    }}
                  />
                )
              : undefined
          }
          items={[
            ...(openDetailsBackLabel !== undefined
              ? [
                  {
                    label: 'Open Piece Details',
                    icon: IconFileMusic,
                    onSelect: () =>
                      navigate(`/pieces/${piece.id}`, {
                        state: { backLabel: openDetailsBackLabel },
                      }),
                  },
                ]
              : []),
            // Each item is left out without its permission; with none
            // left, ContextMenu doesn't open at all. Favoriting saves the
            // whole piece, so it needs `edit`.
            ...(canEdit
              ? [
                  {
                    label: piece.favorite ? 'Remove from Favorites' : 'Add to Favorites',
                    icon: piece.favorite ? IconHeartOff : IconHeart,
                    onSelect: () => favoriteMutation.mutate(),
                  },
                ]
              : []),
            // Added to the end of the list.
            ...(canPractice && practiceList
              ? [
                  {
                    label: onPracticeList ? 'Remove from Practice List' : 'Add to Practice List',
                    icon: onPracticeList ? IconPlaylistX : IconPlaylistAdd,
                    onSelect: () => practiceListMutation.mutate(!onPracticeList),
                  },
                ]
              : []),
            ...(canCreate
              ? [
                  {
                    label: 'Add to setlist',
                    icon: IconCalendarPlus,
                    onSelect: () => setPickerOpen(true),
                  },
                  // Binders follow setlists' permissions: adding needs `create`.
                  {
                    label: 'Add to binder',
                    icon: BinderPlusIcon,
                    onSelect: () => setBinderPickerOpen(true),
                  },
                ]
              : []),
            ...(extraItems ?? []),
            ...(canEdit
              ? [
                  {
                    label: 'Edit piece…',
                    icon: IconPencil,
                    onSelect: () => {
                      setEditMounted(true)
                      setEditOpen(true)
                    },
                  },
                ]
              : []),
            ...(canDelete
              ? [
                  {
                    label: 'Delete piece',
                    icon: IconTrash,
                    destructive: true,
                    onSelect: async () => {
                      const confirmed = await confirmAction({
                        title: `Delete "${piece.title}"?`,
                        message: "This can't be undone.",
                        confirmLabel: 'Delete piece',
                      })
                      if (confirmed) deleteMutation.mutate()
                    },
                  },
                ]
              : []),
          ]}
        >
          {children}
        </ContextMenu>
        {editMounted && (
          <EditPieceModal
            piece={piece}
            open={editOpen}
            onClose={() => setEditOpen(false)}
            siblingPieces={siblingPieces}
          />
        )}
        {canCreate && pickerOpen && (
          <AddToSetlistPicker
            pieceId={piece.id}
            anchorRef={cardRef}
            onClose={() => setPickerOpen(false)}
          />
        )}
        {canCreate && binderPickerOpen && (
          <AddToBinderPicker
            piece={{
              id: piece.id,
              title: piece.title,
              composer: piece.composer.values[0]?.name ?? '',
            }}
            anchorRef={cardRef}
            onClose={() => setBinderPickerOpen(false)}
          />
        )}
      </div>
    )
  },
)
