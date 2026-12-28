// Durations are stored as whole seconds. Shown, they read as formatDuration
// writes them; in a field they're typed as mm:ss, however long.

/** A duration as shown: "4:25", or "1:28:05" from an hour, as the Set PDF
 *  writes it (formatDuration, internal/setlistpdf). */
export function formatDuration(seconds: number): string {
  if (seconds < 3600) return secondsToMMSS(seconds)
  return `${Math.floor(seconds / 3600)}:${secondsToMMSS(seconds % 3600).padStart(5, '0')}`
}

/** A duration as a field holds it: minutes and seconds only ("88:05"), the
 *  form mmssToSeconds reads back. */
export function secondsToMMSS(seconds: number): string {
  const mm = Math.floor(seconds / 60)
  const ss = seconds % 60
  return `${mm}:${String(ss).padStart(2, '0')}`
}

const MMSS_PATTERN = /^(\d+):([0-5]\d)$/

/** Returns null for anything not in strict mm:ss form (e.g. "3:7", "abc"). */
export function mmssToSeconds(value: string): number | null {
  const match = MMSS_PATTERN.exec(value.trim())
  if (!match) return null
  return Number(match[1]) * 60 + Number(match[2])
}
