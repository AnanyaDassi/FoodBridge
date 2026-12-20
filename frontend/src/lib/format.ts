const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })

/** "20 Dec 2026, 14:33" in the person's own language and time zone. */
export function formatDate(iso: string) {
  return dateFormat.format(new Date(iso))
}
