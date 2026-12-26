import assert from "node:assert/strict"
import { test } from "node:test"

import type { Synchronization } from "../src/collections/collection-api.ts"
import { summarizeDashboard } from "../src/dashboard/dashboard.ts"
import type { LoansResponse } from "../src/loans/loans-api.ts"
import {
  addDays,
  parseFilters as loanFilters,
  selectLoans,
} from "../src/loans/loans.ts"
import type { ReservationsResponse } from "../src/reservations/reservations-api.ts"
import {
  parseFilters as reservationFilters,
  selectReservations,
  type Reservation,
} from "../src/reservations/reservations.ts"

const today = "2026-10-25"
const lastSuccess = "2026-10-25T10:00:00Z"
const now = Date.parse(lastSuccess)
const networks = [
  { id: "alpha", name: "Alpha", configuredOrder: 1 },
  { id: "beta", name: "Beta", configuredOrder: 0 },
]

function synchronization(
  networkId: string,
  overrides: Partial<Synchronization> = {}
): Synchronization {
  return {
    networkId,
    coverage: "complete",
    result: "success",
    lastAttemptAt: lastSuccess,
    lastCompleteSuccessAt: lastSuccess,
    hasCurrentAccountCoverage: true,
    isStale: false,
    ...overrides,
  }
}

const common = {
  networks,
  borrowers: [],
  synchronizations: networks.map(({ id }) => synchronization(id)),
  hasConfiguredAccounts: true,
  timeZone: "Europe/Paris",
}

function read<T>(data: T, error = false, at = now) {
  return { data, error, now: at }
}

function loan(networkId: string, days: number) {
  return {
    id: `${days}`,
    title: "Synthetic loan",
    networkId,
    borrowerId: "reader",
    dueDate: addDays(today, days),
  }
}

function reservation(
  id: string,
  networkId: string,
  days: number | null,
  status: Reservation["status"] = "available"
): Reservation {
  return {
    id,
    title: "Synthetic reservation",
    author: null,
    networkId,
    borrowerId: "reader",
    pickupLibraryId: null,
    pickupLibrary: null,
    status,
    statusLabel: null,
    reservedOn: "2026-10-01",
    reservedOnEstimated: false,
    availableOn: null,
    availableOnEstimated: false,
    pickupDeadline: days === null ? null : addDays(today, days),
    queuePosition: null,
    suspensionStartsOn: null,
    suspensionEndsOn: null,
  }
}

test("counts use the same subsets as destination filters, in configured network order", () => {
  const loans: LoansResponse = {
    ...common,
    loans: [-1, 0, 2, 3, 6, 7].map((days) =>
      loan(days === 0 ? "alpha" : "beta", days)
    ),
  }
  const reservations: ReservationsResponse = {
    ...common,
    pickupLibraries: [],
    reservations: [
      reservation("expired", "beta", -1),
      reservation("very-close", "alpha", 2),
      reservation("close", "beta", 6),
      reservation("watch", "beta", 7),
      reservation("no-deadline", "beta", null),
      reservation("suspended", "beta", 0, "suspended"),
    ],
  }
  const dashboard = summarizeDashboard(read(loans), read(reservations), today)
  const [beta, alpha] = dashboard.networks
  assert.deepEqual([beta.id, alpha.id], ["beta", "alpha"])
  assert.equal(dashboard.showWarning, false)

  for (const [metric, expected] of [
    [beta.loans.total, ["-1", "2", "3", "6", "7"]],
    [dashboard.overdueLoans, ["-1"]],
    [dashboard.urgentLoans, ["0", "2"]],
  ] as const) {
    const url = new URL(metric.to, "http://localhost")
    assert.equal(url.pathname, "/loans")
    const filters = loanFilters(url.searchParams, networks, [])
    assert.deepEqual(
      selectLoans(loans.loans, filters, today).map(({ id }) => id),
      expected
    )
    assert.equal(metric.count, expected.length)
  }

  for (const [metric, expected] of [
    [
      beta.reservations.total,
      ["expired", "close", "watch", "no-deadline", "suspended"],
    ],
    [beta.reservations.available, ["expired", "close", "watch", "no-deadline"]],
    [dashboard.urgentReservations, ["expired", "very-close"]],
  ] as const) {
    const url = new URL(metric.to, "http://localhost")
    assert.equal(url.pathname, "/reservations")
    const filters = reservationFilters(url.searchParams, reservations)
    assert.deepEqual(
      selectReservations(reservations.reservations, filters, today).map(
        ({ id }) => id
      ),
      expected
    )
    assert.equal(metric.count, expected.length)
  }

  assert.equal(beta.loans.nextReturn, addDays(today, 2))
  assert.equal(alpha.loans.nextReturn, today)
  assert.equal(beta.reservations.nextPickup, addDays(today, 6))
})

test("upcoming dates can be distant, and missing or expired dates do not erase availability", () => {
  const loans: LoansResponse = {
    ...common,
    loans: [loan("beta", -1), loan("alpha", 20)],
  }
  const reservations: ReservationsResponse = {
    ...common,
    pickupLibraries: [],
    reservations: [
      reservation("expired", "beta", -1),
      reservation("no-deadline", "beta", null),
      reservation("later", "alpha", 25),
      reservation("first", "alpha", 20),
    ],
  }
  const {
    networks: [beta, alpha],
    overdueLoans,
    urgentReservations,
  } = summarizeDashboard(read(loans), read(reservations), today)
  assert.equal(beta.loans.nextReturn, null)
  assert.equal(beta.reservations.nextPickup, null)
  assert.equal(beta.reservations.available.count, 2)
  assert.equal(overdueLoans.count, 1)
  assert.equal(urgentReservations.count, 1)
  assert.equal(alpha.loans.nextReturn, addDays(today, 20))
  assert.equal(alpha.reservations.nextPickup, addDays(today, 20))
})

test("empty snapshot coverage, stale data and read failures remain collection-specific", () => {
  const loans: LoansResponse = {
    ...common,
    loans: [],
    synchronizations: [
      synchronization("alpha"),
      synchronization("beta", { result: "failed" }),
    ],
  }
  const reservations: ReservationsResponse = {
    ...common,
    reservations: [],
    pickupLibraries: [],
    synchronizations: [
      synchronization("alpha", { coverage: "partial", result: "partial" }),
      synchronization("beta", {
        coverage: "unavailable",
        result: null,
        lastCompleteSuccessAt: null,
      }),
    ],
  }
  const dashboard = summarizeDashboard(read(loans), read(reservations), today)
  const [beta, alpha] = dashboard.networks
  assert.equal(alpha.loans.status, "current")
  assert.equal(alpha.reservations.status, "known")
  assert.equal(alpha.reservations.total.count, 0)
  assert.equal(beta.loans.status, "known")
  assert.equal(beta.loans.total.count, 0)
  assert.match(beta.loans.messages.join(" "), /échoué/)
  assert.equal(beta.reservations.status, "unavailable")
  assert.equal(dashboard.showWarning, true)

  const missingReservations = summarizeDashboard(
    read(loans),
    read(undefined, true),
    today
  )
  assert.equal(missingReservations.networks[1].loans.status, "current")
  assert.equal(
    missingReservations.networks[1].reservations.status,
    "unavailable"
  )
  const staleLoans = summarizeDashboard(
    read(loans, true, now + 86_400_001),
    read(reservations),
    today
  )
  assert.equal(staleLoans.networks[1].loans.status, "known")
  assert.match(
    staleLoans.networks[1].loans.messages.join(" "),
    /ne sont plus à jour/
  )
})

test("last-known deadlines and urgency advance with the application calendar", () => {
  const loans: LoansResponse = {
    ...common,
    loans: [loan("beta", 0), loan("beta", 8)],
  }
  const reservations: ReservationsResponse = {
    ...common,
    pickupLibraries: [],
    reservations: [reservation("pickup", "beta", 3)],
    synchronizations: [
      synchronization("alpha"),
      synchronization("beta", { result: "failed" }),
    ],
  }
  const before = summarizeDashboard(read(loans), read(reservations), today)
  const after = summarizeDashboard(
    read(loans),
    read(reservations),
    addDays(today, 1)
  )
  assert.equal(before.urgentReservations.count, 0)
  assert.equal(after.urgentReservations.count, 1)
  assert.equal(after.reservationsCurrent, false)
  assert.equal(before.networks[0].loans.nextReturn, today)
  assert.equal(after.networks[0].loans.nextReturn, addDays(today, 8))
  const afterPickup = summarizeDashboard(
    read(loans),
    read(reservations),
    addDays(today, 4)
  )
  assert.equal(afterPickup.networks[0].reservations.nextPickup, null)
  assert.equal(afterPickup.urgentReservations.count, 1)
})
