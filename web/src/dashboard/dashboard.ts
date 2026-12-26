import {
  isCurrent,
  isStale,
  type CollectionResponse,
} from "../collections/collection-api.ts"
import type { LoansResponse } from "../loans/loans-api.ts"
import {
  emptyFilters as emptyLoanFilters,
  filterParams as loanFilterParams,
  selectLoans,
  type Filters as LoanFilters,
  type Loan,
} from "../loans/loans.ts"
import type { ReservationsResponse } from "../reservations/reservations-api.ts"
import {
  emptyFilters as emptyReservationFilters,
  filterParams as reservationFilterParams,
  selectReservations,
  type Reservation,
  type ReservationFilters,
} from "../reservations/reservations.ts"

type CollectionRead<T> = { data: T | undefined; error: boolean; now: number }

type CollectionHealth = {
  status: "loading" | "unavailable" | "known" | "current"
  messages: string[]
}

type Metric = { count: number; to: string }

function collectionHealth(
  read: CollectionRead<CollectionResponse>,
  network: string
): CollectionHealth {
  const state = read.data?.synchronizations.find((s) => s.networkId === network)
  if (!state && !read.data && !read.error)
    return { status: "loading", messages: [] }

  const messages = []
  if (read.error) messages.push("Lecture des données impossible.")
  if (state?.result === "failed")
    messages.push("La dernière synchronisation a échoué.")
  if (state?.result === "partial")
    messages.push("La dernière synchronisation est incomplète.")
  if (!state || state.coverage === "unavailable") {
    if (state)
      messages.push("Aucune donnée vérifiée pour les comptes de ce réseau.")
    if (!messages.length) messages.push("Données indisponibles.")
    return { status: "unavailable", messages }
  }

  if (!read.error && isCurrent(state, read.now))
    return { status: "current", messages: [] }

  if (state.coverage === "partial")
    messages.push("Données connues pour une partie des comptes.")
  if (isStale(state, read.now))
    messages.push("Les données ne sont plus à jour.")
  if (!messages.length)
    messages.push("La mise à jour des données reste à confirmer.")
  return { status: "known", messages }
}

function loanMetric(
  items: Loan[],
  today: string,
  subset: Partial<LoanFilters>
): Metric {
  const filters = { ...emptyLoanFilters, ...subset }
  const params = loanFilterParams(filters)
  return {
    count: selectLoans(items, filters, today).length,
    to: `/loans?${params}`,
  }
}

function reservationMetric(
  items: Reservation[],
  today: string,
  subset: Partial<ReservationFilters>
): Metric {
  const filters = { ...emptyReservationFilters, ...subset }
  const params = reservationFilterParams(filters)
  return {
    count: selectReservations(items, filters, today).length,
    to: `/reservations?${params}`,
  }
}

function hasKnownData({ status }: CollectionHealth) {
  return status === "known" || status === "current"
}

function nextDate(dates: (string | null)[], today: string): string | null {
  let next = null
  for (const date of dates) {
    if (date && date >= today && (next === null || date < next)) next = date
  }
  return next
}

export function summarizeDashboard(
  loanRead: CollectionRead<LoansResponse>,
  reservationRead: CollectionRead<ReservationsResponse>,
  today: string
) {
  const configuredNetworks = new Map(
    [
      ...(reservationRead.data?.networks ?? []),
      ...(loanRead.data?.networks ?? []),
    ].map((network) => [network.id, network] as const)
  )
  const networks = [...configuredNetworks.values()]
    .sort(
      (a, b) =>
        (a.configuredOrder ?? Number.MAX_SAFE_INTEGER) -
          (b.configuredOrder ?? Number.MAX_SAFE_INTEGER) ||
        a.name.localeCompare(b.name, "fr") ||
        a.id.localeCompare(b.id)
    )
    .map(({ id: network, name }) => {
      const loans = collectionHealth(loanRead, network)
      const reservations = collectionHealth(reservationRead, network)
      const loanItems = loanRead.data?.loans ?? []
      const reservationItems = reservationRead.data?.reservations ?? []
      const networkLoans = { ...emptyLoanFilters, network }
      const networkReservations = { ...emptyReservationFilters, network }
      const availableFilters = {
        ...networkReservations,
        status: "available",
      } as const
      const nextReturn = nextDate(
        selectLoans(loanItems, networkLoans, today).map(
          ({ dueDate }) => dueDate
        ),
        today
      )
      const nextPickup = nextDate(
        selectReservations(reservationItems, availableFilters, today).map(
          ({ pickupDeadline }) => pickupDeadline
        ),
        today
      )
      return {
        id: network,
        name,
        loans: {
          ...loans,
          total: loanMetric(loanItems, today, { network }),
          nextReturn,
        },
        reservations: {
          ...reservations,
          total: reservationMetric(reservationItems, today, { network }),
          available: reservationMetric(
            reservationItems,
            today,
            availableFilters
          ),
          nextPickup,
        },
      }
    })

  const knownLoanNetworks = new Set(
    networks.filter(({ loans }) => hasKnownData(loans)).map(({ id }) => id)
  )
  const knownReservationNetworks = new Set(
    networks
      .filter(({ reservations }) => hasKnownData(reservations))
      .map(({ id }) => id)
  )
  const knownLoans = (loanRead.data?.loans ?? []).filter(({ networkId }) =>
    knownLoanNetworks.has(networkId)
  )
  const knownReservations = (reservationRead.data?.reservations ?? []).filter(
    ({ networkId }) => knownReservationNetworks.has(networkId)
  )

  return {
    networks,
    overdueLoans: loanMetric(knownLoans, today, { severities: ["overdue"] }),
    urgentLoans: loanMetric(knownLoans, today, { severities: ["very-close"] }),
    urgentReservations: reservationMetric(knownReservations, today, {
      status: "available",
      severities: ["expired", "very-close"],
    }),
    loansCurrent: networks.every(({ loans }) => loans.status === "current"),
    reservationsCurrent: networks.every(
      ({ reservations }) => reservations.status === "current"
    ),
    showWarning:
      loanRead.error ||
      reservationRead.error ||
      networks.some(({ loans, reservations }) =>
        [loans, reservations].some(
          ({ status }) => status === "known" || status === "unavailable"
        )
      ),
  }
}
