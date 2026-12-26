import assert from "node:assert/strict"
import { test } from "node:test"

import {
  decodeReservations,
  type ReservationsResponse,
} from "../src/reservations/reservations-api.ts"
import {
  emptyFilters,
  filterParams,
  parseFilters,
  pickupSeverity,
  relativePickupDeadline,
  selectReservations,
  type Reservation,
} from "../src/reservations/reservations.ts"

const today = "2026-10-25"
const reservation: Reservation = {
  id: "reservation",
  title: "Synthetic title",
  author: null,
  networkId: "example",
  borrowerId: "reader",
  pickupLibraryId: "branch",
  pickupLibrary: "Centre",
  status: "available",
  statusLabel: null,
  reservedOn: "2026-10-10",
  reservedOnEstimated: true,
  availableOn: "2026-10-20",
  availableOnEstimated: true,
  pickupDeadline: today,
  queuePosition: null,
  suspensionStartsOn: null,
  suspensionEndsOn: null,
}

const options = {
  networks: [{ id: "example", name: "Synthetic network" }],
  borrowers: [{ id: "reader", name: "Synthetic reader" }],
  pickupLibraries: [{ id: "branch", name: "Centre" }],
}

test("pickup urgency respects inclusive boundaries and has explicit expiration wording", () => {
  const days = [-1, 0, 2, 3, 6, 7, 13, 14]
  assert.deepEqual(days.map(pickupSeverity), [
    "expired",
    "very-close",
    "very-close",
    "close",
    "close",
    "watch",
    "watch",
    "normal",
  ])
  assert.equal(relativePickupDeadline(-2), "Expirée depuis 2 jours")
  assert.equal(relativePickupDeadline(0), "Aujourd’hui")
})

test("filters preserve API order, union exact deadlines and only match available statuses", () => {
  const reservations: Reservation[] = [
    { ...reservation, id: "expired", pickupDeadline: "2026-10-24" },
    { ...reservation, id: "today" },
    { ...reservation, id: "close", pickupDeadline: "2026-10-30" },
    { ...reservation, id: "no deadline", pickupDeadline: null },
    { ...reservation, id: "suspended", status: "suspended" },
    { ...reservation, id: "unknown", status: "unknown", pickupDeadline: null },
  ]
  const idsFor = (filters = emptyFilters, date = today) =>
    selectReservations(reservations, filters, date).map((item) => item.id)
  assert.deepEqual(
    idsFor(),
    reservations.map((item) => item.id)
  )
  assert.deepEqual(idsFor({ ...emptyFilters, status: "available" }), [
    "expired",
    "today",
    "close",
    "no deadline",
  ])
  assert.deepEqual(
    idsFor({ ...emptyFilters, severities: ["very-close", "expired"] }),
    ["expired", "today"]
  )
  assert.deepEqual(idsFor({ ...emptyFilters, severities: ["close"] }), [
    "close",
  ])
  assert.deepEqual(idsFor({ ...emptyFilters, severities: ["very-close"] }), [
    "today",
  ])
  assert.deepEqual(
    idsFor({ ...emptyFilters, severities: ["very-close"] }, "2026-10-26"),
    []
  )
  assert.deepEqual(idsFor({ ...emptyFilters, severities: ["no-deadline"] }), [
    "no deadline",
  ])
  assert.deepEqual(
    idsFor({
      ...emptyFilters,
      status: "suspended",
      severities: ["very-close"],
    }),
    []
  )
  assert.deepEqual(
    idsFor({
      ...emptyFilters,
      pickupLibrary: "another-branch",
      borrower: "reader",
    }),
    []
  )
})

test("URL filters round-trip repeated severities and leave unspecified dimensions clear", () => {
  const filters = parseFilters(
    new URLSearchParams(
      "network=example&pickupLibrary=branch&status=available&severity=expired&severity=very-close&severity=unknown"
    ),
    options
  )
  assert.deepEqual(filters, {
    ...emptyFilters,
    network: "example",
    pickupLibrary: "branch",
    status: "available",
    severities: ["expired", "very-close"],
  })
  assert.deepEqual(parseFilters(filterParams(filters), options), filters)
  assert.deepEqual(parseFilters(new URLSearchParams(), options), emptyFilters)
})

test("API decoder preserves nullable reservation metadata and rejects invalid values", () => {
  const response: ReservationsResponse = {
    ...options,
    reservations: [reservation],
    synchronizations: [],
    timeZone: "Europe/Paris",
    hasConfiguredAccounts: true,
  }
  assert.deepEqual(decodeReservations(response), response)
  for (const cover of [null, "/covers/example.webp"]) {
    const withCover = { ...response, reservations: [{ ...reservation, cover }] }
    assert.deepEqual(decodeReservations(withCover), withCover)
  }
  for (const invalid of [
    { cover: 42 },
    { pickupDeadline: "2026-02-30" },
    { status: "toString" },
    { queuePosition: "3" },
    { reservedOnEstimated: null },
  ]) {
    assert.throws(() =>
      decodeReservations({
        ...response,
        reservations: [{ ...reservation, ...invalid }],
      })
    )
  }
})
