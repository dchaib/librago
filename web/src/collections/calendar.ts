export const applicationTimeZone = "Europe/Paris"

export function calendarDate(
  now: Date,
  timeZone = applicationTimeZone
): string {
  const parts = new Intl.DateTimeFormat("en", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now)
  const part = (type: string) =>
    parts.find((value) => value.type === type)!.value
  return `${part("year")}-${part("month")}-${part("day")}`
}

// ISO calendar dates are compared as ordinal days, never elapsed local hours.
export function remainingDays(dueDate: string, today: string): number {
  return (
    (Date.parse(`${dueDate}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) /
    86_400_000
  )
}

export function deadlineSeverity(days: number) {
  if (days < 0) return "past"
  if (days <= 2) return "very-close"
  if (days <= 6) return "close"
  if (days <= 13) return "watch"
  return "normal"
}

export function relativeUpcomingDeadline(days: number): string {
  if (days === 0) return "Aujourd’hui"
  if (days === 1) return "Demain"
  return `Dans ${days} jours`
}
