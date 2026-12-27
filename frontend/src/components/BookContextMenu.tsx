import { IconPencil, IconTrash } from '@tabler/icons-react'
import { BinderPlusIcon } from './BinderIcons'
import { forwardRef, useRef, useState, type ReactNode } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { deleteBook } from '../api/books'
import { ApiError } from '../api/client'
import type { Book } from '../api/types'
import { hasPermission, useAuth } from '../lib/AuthContext'
import { ContextMenu, type ContextMenuHandle } from './ContextMenu'
import { EditBookModal } from './EditBookModal'
import { AddBookToBinderPicker } from './AddBookToBinderPicker'
import { confirmAction, showAlert } from '../lib/dialogs'
import { plural } from '../lib/localeFormat'

interface BookContextMenuProps {
  book: Book
  children: ReactNode
  /** Passed through to ContextMenu — set when a caller supplies its own
   * custom-positioned trigger via this component's forwarded ref instead
   * (see BookGridCard, which anchors its trigger to the cover). */
  hideTriggerButton?: boolean
}

// Shared right-click menu for book cards (grid + list), mirroring
// PieceContextMenu.tsx: "Edit Book" and, at the end, a destructive
// "Delete Book". No favorite toggle here — Book has no such field.
export const BookContextMenu = forwardRef<ContextMenuHandle, BookContextMenuProps>(
  function BookContextMenu({ book, children, hideTriggerButton }, ref) {
    const [editOpen, setEditOpen] = useState(false)
    const queryClient = useQueryClient()
    const canEdit = hasPermission(useAuth(), 'edit')
    const canDelete = hasPermission(useAuth(), 'delete')
    // Binder-building: hidden without create, as for setlists.
    const canCreate = hasPermission(useAuth(), 'create')
    const [binderPickerOpen, setBinderPickerOpen] = useState(false)
    const cardRef = useRef<HTMLDivElement>(null)

    // Cascade delete, not the lighter unlink-pieces or empty-books-only
    // alternatives: removes the Book *and* every Piece referencing it in
    // one action — the single
    // largest-blast-radius action in the app, so the confirmation names
    // the piece count explicitly rather than reusing Piece's plain
    // "this can't be undone." Hard delete, no undo either way (CLAUDE.md >
    // File handling), confirmed through the shared dialog like Piece's.
    const deleteMutation = useMutation({
      mutationFn: () => deleteBook(book.id),
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: ['books'] })
        queryClient.invalidateQueries({ queryKey: ['bookFacets'] })
        queryClient.invalidateQueries({ queryKey: ['pieces'] })
        queryClient.invalidateQueries({ queryKey: ['piece'] })
      },
      onError: (error) => {
        showAlert(error instanceof ApiError ? error.message : 'Could not delete this book.')
      },
    })

    function confirmMessage(): string {
      if (book.pieceCount === 0) return 'This can’t be undone.'
      const pieces = plural(book.pieceCount, {
        one: 'the 1 piece',
        other: `all ${book.pieceCount} pieces`,
      })
      return `This also permanently deletes ${pieces} in this book. This can’t be undone.`
    }

    return (
      // A one-cell grid: it anchors the Add to Binder picker, and passes the
      // grid row's stretched height down to the card as the menu's own
      // wrapper did (BookGridCard bottom-aligns its cover by it). Its one
      // column is minmax(0, 1fr) and it can shrink (min-w-0), so a long
      // credit line can't widen the card past its column, as Firefox
      // otherwise lets it, stretching the cover with it.
      <div ref={cardRef} className="grid min-w-0 grid-cols-1">
        <ContextMenu
          ref={ref}
          hideTriggerButton={hideTriggerButton}
          items={[
            // Each item is left out without its permission; with none,
            // ContextMenu doesn't open at all. Add to Binder adds the whole
            // book, live (3A of
            // https://claude.ai/artifact/C8dxKce6gUHgRDU33QoAWD).
            ...(canCreate
              ? [
                  {
                    label: 'Add to binder',
                    icon: BinderPlusIcon,
                    onSelect: () => setBinderPickerOpen(true),
                  },
                ]
              : []),
            ...(canEdit
              ? [{ label: 'Edit book…', icon: IconPencil, onSelect: () => setEditOpen(true) }]
              : []),
            ...(canDelete
              ? [
                  {
                    label: 'Delete book',
                    icon: IconTrash,
                    destructive: true,
                    onSelect: async () => {
                      const confirmed = await confirmAction({
                        title: `Delete “${book.bookTitle}”?`,
                        message: confirmMessage(),
                        confirmLabel: 'Delete book',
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
        <EditBookModal book={book} open={editOpen} onClose={() => setEditOpen(false)} />
        {canCreate && binderPickerOpen && (
          <AddBookToBinderPicker
            book={{
              id: book.id,
              title: book.bookTitle,
              pieceCount: book.pieceCount,
              coverHash: (book.hasCustomCover ? book.coverImageHash : null) ?? book.fileHash ?? '',
            }}
            anchorRef={cardRef}
            onClose={() => setBinderPickerOpen(false)}
          />
        )}
      </div>
    )
  },
)
