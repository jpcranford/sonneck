/** Safari's engine: every iPhone and iPad browser, and desktop Safari. For
 * the few places it measures or draws differently from the others. */
export const isWebKit =
  typeof navigator !== 'undefined' &&
  /AppleWebKit/.test(navigator.userAgent) &&
  !/Chrome\/|Chromium|Android/.test(navigator.userAgent)
