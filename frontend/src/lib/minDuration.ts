// This app's mutations hit a local SQLite backend and routinely resolve
// in under a browser paint frame (confirmed: a Book PATCH round-trips in
// ~1-15ms in practice). Any "in progress" UI gated purely on
// isPending/a manual save-state flag — a moving-stripe animation, a
// "Saving…" button label — can mount and unmount before it's ever
// actually painted, which reads as nothing having happened rather than
// as a fast success. Real bug this fixes: the Book Properties Edit Menu's
// stripe-animated Save button (EditBookModal.tsx) never visibly animated
// because its "saving" state lasted ~10ms.
//
// Two ways to hold it on screen for at least minMs, neither adding any
// delay to a request that takes longer than that by itself:
//
// atLeast, for a label tied to the mutation's own isPending (most of them):
// wrap the request in mutationFn, and isPending, the window closing and the
// refresh all wait together, so the button can't flip back to "Save" while
// its window is still open. A failure isn't held: its message shows at once.
//
// afterMinDuration, for a state the component keeps itself (Edit Piece's
// two buttons, Edit Book's stripes): call it from onSuccess with the
// Date.now() captured right before mutate().
export const MIN_PROGRESS_DISPLAY_MS = 250

export async function atLeast<T>(
  work: Promise<T>,
  minMs: number = MIN_PROGRESS_DISPLAY_MS,
): Promise<T> {
  const [result] = await Promise.all([
    work,
    new Promise<void>((resolve) => setTimeout(resolve, minMs)),
  ])
  return result
}

export function afterMinDuration(
  startedAt: number,
  callback: () => void,
  minMs: number = MIN_PROGRESS_DISPLAY_MS,
): void {
  const remaining = minMs - (Date.now() - startedAt)
  if (remaining > 0) {
    setTimeout(callback, remaining)
  } else {
    callback()
  }
}
