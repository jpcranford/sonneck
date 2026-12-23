// Formatting that follows a language's own rules through the browser's
// Intl, so wording built from numbers and dates needs no rework once the
// app is translated: plural forms (English has two; Polish and Arabic have
// more), relative times ("yesterday", "3 weeks ago") and date ranges
// ("Dec 13–19", "13–19 déc.").

/** Plural forms of one word or phrase, by Intl plural category; `other` is
 * required and used for any category a language has but the forms lack. */
export type PluralForms = Partial<Record<Intl.LDMLPluralRule, string>> & { other: string }

/** The form of `forms` that `n` takes. `locale` is the language the forms
 * are written in (English until the app is translated). */
export function plural(n: number, forms: PluralForms, locale = 'en'): string {
  const category = new Intl.PluralRules(locale).select(n)
  return forms[category] ?? forms.other
}

/** "today", "yesterday", "9 days ago", then weeks from 14 days, then months
 * from 60, in the viewer's language (or `locale`). */
export function relativeDays(days: number, locale?: string): string {
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' })
  if (days < 14) return rtf.format(-days, 'day')
  if (days < 60) return rtf.format(-Math.round(days / 7), 'week')
  return rtf.format(-Math.round(days / 30), 'month')
}

/** Two date-only values ("YYYY-MM-DD") as one range in the viewer's
 * language (or `locale`), sharing what they have in common: "Dec 13 – 19",
 * "Nov 29 – Dec 5". Calendar days, so formatted in UTC (lib/dateOnly.ts). */
export function formatDateRange(
  from: string,
  to: string,
  options: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric' },
  locale?: string,
): string {
  return new Intl.DateTimeFormat(locale, { ...options, timeZone: 'UTC' }).formatRange(
    new Date(from),
    new Date(to),
  )
}

/** The browser locale's first day of the week, for a week start left to
 * follow it. */
export function localeWeekStart(): 'sunday' | 'monday' {
  try {
    const locale = new Intl.Locale(navigator.language) as Intl.Locale & {
      getWeekInfo?: () => { firstDay: number }
      weekInfo?: { firstDay: number }
    }
    const firstDay = locale.getWeekInfo?.().firstDay ?? locale.weekInfo?.firstDay
    return firstDay === 1 ? 'monday' : 'sunday'
  } catch {
    return 'sunday'
  }
}
