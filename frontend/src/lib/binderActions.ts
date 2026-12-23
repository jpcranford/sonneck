import type { QueryClient } from '@tanstack/react-query'
import { ApiError } from '../api/client'
import {
  deleteBinder,
  MAX_PINNED_BINDERS,
  pinOrder,
  setBinderPins,
  type Binder,
} from '../api/binders'
import { confirmAction, showAlert } from './dialogs'

// Binder actions shared by the Binders library's cards and the sidebar's
// binder menus.

/** Asks, then deletes. Resolves true once the binder is gone. */
export async function confirmDeleteBinder(b: Binder, queryClient: QueryClient) {
  const ok = await confirmAction({
    title: `Delete "${b.name}"?`,
    message: "Its pieces stay in your library. This can't be undone.",
    confirmLabel: 'Delete binder',
  })
  if (!ok) return false
  try {
    await deleteBinder(b.id)
    queryClient.invalidateQueries({ queryKey: ['binders'] })
    queryClient.removeQueries({ queryKey: ['binder', b.id] })
    return true
  } catch (e) {
    showAlert(e instanceof ApiError ? e.message : "Couldn't delete the binder.")
    return false
  }
}

/** Pins or unpins. Resolves 'full' without changing anything when pinning a
 * sixth: the caller asks which pin it replaces (ReplacePinModal). */
export async function toggleBinderPin(b: Binder, binders: Binder[], queryClient: QueryClient) {
  const pins = pinOrder(binders)
  if (b.pinPosition === null && pins.length >= MAX_PINNED_BINDERS) return 'full'
  const next = b.pinPosition !== null ? pins.filter((x) => x !== b.id) : [...pins, b.id]
  try {
    await setBinderPins(next)
    queryClient.invalidateQueries({ queryKey: ['binders'] })
    queryClient.invalidateQueries({ queryKey: ['binder'] })
  } catch (e) {
    showAlert(e instanceof ApiError ? e.message : "Couldn't change the pin.")
  }
  return 'done'
}
