// The two binder icons (Tabler style, drawn for Sonneck: Tabler has no book
// pair like this): a closed book for a manual binder, and the same book with
// Tabler's own bolt for a smart one. 24-unit box, 2px round strokes, like
// every Tabler icon.

export function BinderIcon({ size = 24, className }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M18 4v16h-12a2 2 0 0 1 -2 -2v-12a2 2 0 0 1 2 -2h12" />
      <path d="M18 16h-12a2 2 0 0 0 -2 2" />
      <path d="M8 8h6" />
    </svg>
  )
}

export function SmartBinderIcon({ size = 24, className }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M8 8h6" />
      <path d="M13 20h-7a2 2 0 0 1 -2 -2v-12a2 2 0 0 1 2 -2h12v8.5" />
      <path d="M14 16h-8a2 2 0 0 0 -2 2" />
      <path d="M19 16l-2 3h4l-2 3" />
    </svg>
  )
}
