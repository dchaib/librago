import {
  deadlineSeverity,
  relativeUpcomingDeadline,
  remainingDays,
} from "../collections/calendar.ts"
import type { Option } from "../collections/collection-api.ts"

export const statusLabels = {
  available: "Disponible",
  "soon-available": "Bientôt disponible",
  unavailable: "Pas encore disponible",
  suspended: "Suspendue",
  unknown: "État inconnu",
}
export type Status = keyof typeof statusLabels
export function isStatus(value: unknown): value is Status {
  return typeof value === "string" && Object.hasOwn(statusLabels, value)
}
export const statusOptions = Object.entries(statusLabels).map(([id, name]) => ({
  id,
  name,
}))

export const pickupSeverities = [
  "expired",
  "very-close",
  "close",
  "watch",
  "normal",
  "no-deadline",
] as const
export type PickupSeverity = (typeof pickupSeverities)[number]
export const pickupSeverityLabels: Record<PickupSeverity, string> = {
  expired: "Date limite de retrait dépassée",
  "very-close": "Date limite de retrait très proche · 0–2 jours",
  close: "Date limite de retrait proche · 3–6 jours",
  watch: "À surveiller · 7–13 jours",
  normal: "Plus tard · 14 jours et plus",
  "no-deadline": "Sans date limite de retrait",
}

export type Reservation = {
  id: string
  title: string
  author: string | null
  cover?: string | null
  networkId: string
  borrowerId: string
  pickupLibraryId: string | null
  pickupLibrary: string | null
  status: Status
  statusLabel: string | null
  reservedOn: string
  reservedOnEstimated: boolean
  availableOn: string | null
  availableOnEstimated: boolean
  pickupDeadline: string | null
  queuePosition: number | null
  suspensionStartsOn: string | null
  suspensionEndsOn: string | null
}

type Options = {
  networks: Option[]
  borrowers: Option[]
  pickupLibraries: Option[]
}
export type ReservationFilters = {
  network: string
  borrower: string
  pickupLibrary: string
  status: Status | ""
  severities: PickupSeverity[]
}
export const emptyFilters: ReservationFilters = {
  network: "",
  borrower: "",
  pickupLibrary: "",
  status: "",
  severities: [],
}

export function parseFilters(
  params: URLSearchParams,
  options: Options
): ReservationFilters {
  const choice = (key: string, choices: Option[]) =>
    choices.find((option) => option.id === params.get(key))?.id ?? ""
  const status = params.get("status")
  return {
    network: choice("network", options.networks),
    borrower: choice("borrower", options.borrowers),
    pickupLibrary: choice("pickupLibrary", options.pickupLibraries),
    status: isStatus(status) ? status : "",
    severities: pickupSeverities.filter((severity) =>
      params.getAll("severity").includes(severity)
    ),
  }
}

export function filterParams(filters: ReservationFilters): URLSearchParams {
  const params = new URLSearchParams()
  if (filters.network) params.set("network", filters.network)
  if (filters.borrower) params.set("borrower", filters.borrower)
  if (filters.pickupLibrary) params.set("pickupLibrary", filters.pickupLibrary)
  if (filters.status) params.set("status", filters.status)
  for (const severity of pickupSeverities)
    if (filters.severities.includes(severity))
      params.append("severity", severity)
  return params
}

export function pickupSeverity(days: number): PickupSeverity {
  const severity = deadlineSeverity(days)
  return severity === "past" ? "expired" : severity
}

export function relativePickupDeadline(days: number): string {
  if (days < 0) return `Expirée depuis ${-days} jour${days < -1 ? "s" : ""}`
  return relativeUpcomingDeadline(days)
}

// The API supplies the default order, which filtering preserves.
export function selectReservations(
  reservations: Reservation[],
  filters: ReservationFilters,
  today: string
): Reservation[] {
  return reservations.filter(
    (reservation) =>
      (!filters.network || filters.network === reservation.networkId) &&
      (!filters.borrower || filters.borrower === reservation.borrowerId) &&
      (!filters.pickupLibrary ||
        filters.pickupLibrary === reservation.pickupLibraryId) &&
      (!filters.status || filters.status === reservation.status) &&
      (!filters.severities.length ||
        (reservation.status === "available" &&
          filters.severities.includes(
            reservation.pickupDeadline
              ? pickupSeverity(remainingDays(reservation.pickupDeadline, today))
              : "no-deadline"
          )))
  )
}
