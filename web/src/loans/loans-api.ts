import {
  calendarDateValue,
  isCollectionResponse,
  nullableText,
  record,
  text,
  type CollectionResponse,
} from "../collections/collection-api.ts"
import type { Loan } from "./loans.ts"

export {
  confidence,
  isCurrent,
  type Synchronization,
} from "../collections/collection-api.ts"
export type LoansResponse = CollectionResponse & { loans: Loan[] }

// Check the transport boundary before data can be used by dates and filters.
export function decodeLoans(value: unknown): LoansResponse {
  if (
    !record(value) ||
    !isCollectionResponse(value) ||
    !Array.isArray(value.loans) ||
    !value.loans.every(
      (loan: unknown) =>
        record(loan) &&
        text(loan.id) &&
        text(loan.title) &&
        nullableText(loan.author) &&
        text(loan.networkId) &&
        text(loan.borrowerId) &&
        calendarDateValue(loan.dueDate)
    )
  )
    throw new Error("Invalid loans response")
  return value as LoansResponse
}

export async function fetchLoans(signal: AbortSignal): Promise<LoansResponse> {
  const response = await fetch("/api/loans", { signal, cache: "no-store" })
  if (!response.ok) throw new Error(`Loans request failed (${response.status})`)
  return decodeLoans(await response.json())
}
