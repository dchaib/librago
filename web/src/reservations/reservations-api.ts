import {
  calendarDateValue,
  isCollectionResponse,
  nullableText,
  option,
  record,
  text,
  type CollectionResponse,
  type Option,
} from "../collections/collection-api.ts"
import { isStatus, type Reservation } from "./reservations.ts"

export type ReservationsResponse = CollectionResponse & {
  reservations: Reservation[]
  pickupLibraries: Option[]
}

const nullableDate = (value: unknown) =>
  value === null || calendarDateValue(value)

export function decodeReservations(value: unknown): ReservationsResponse {
  if (
    !record(value) ||
    !isCollectionResponse(value) ||
    !Array.isArray(value.pickupLibraries) ||
    !value.pickupLibraries.every(option) ||
    !Array.isArray(value.reservations) ||
    !value.reservations.every(
      (reservation: unknown) =>
        record(reservation) &&
        text(reservation.id) &&
        text(reservation.title) &&
        nullableText(reservation.author) &&
        (reservation.cover === undefined || nullableText(reservation.cover)) &&
        text(reservation.networkId) &&
        text(reservation.borrowerId) &&
        nullableText(reservation.pickupLibraryId) &&
        nullableText(reservation.pickupLibrary) &&
        isStatus(reservation.status) &&
        nullableText(reservation.statusLabel) &&
        calendarDateValue(reservation.reservedOn) &&
        typeof reservation.reservedOnEstimated === "boolean" &&
        nullableDate(reservation.availableOn) &&
        typeof reservation.availableOnEstimated === "boolean" &&
        nullableDate(reservation.pickupDeadline) &&
        (reservation.queuePosition === null ||
          Number.isInteger(reservation.queuePosition)) &&
        nullableDate(reservation.suspensionStartsOn) &&
        nullableDate(reservation.suspensionEndsOn)
    )
  )
    throw new Error("Invalid reservations response")
  return value as ReservationsResponse
}

export async function fetchReservations(
  signal: AbortSignal
): Promise<ReservationsResponse> {
  const response = await fetch("/api/reservations", {
    signal,
    cache: "no-store",
  })
  if (!response.ok)
    throw new Error(`Reservations request failed (${response.status})`)
  return decodeReservations(await response.json())
}
