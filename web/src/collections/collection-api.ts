export type Option = { id: string; name: string }
export type NetworkOption = Option & { configuredOrder?: number }

export type Synchronization = {
  networkId: string
  lastAttemptAt: string | null
  lastCompleteSuccessAt: string | null
  result: "success" | "partial" | "failed" | null
  coverage: "complete" | "partial" | "unavailable"
  hasCurrentAccountCoverage: boolean
  isStale: boolean
}

export type CollectionResponse = {
  networks: NetworkOption[]
  borrowers: Option[]
  synchronizations: Synchronization[]
  hasConfiguredAccounts: boolean
  timeZone: string
}

export const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value)
export const text = (value: unknown): value is string =>
  typeof value === "string"
export const nullableText = (value: unknown) => value === null || text(value)
export const calendarDateValue = (value: unknown) =>
  text(value) &&
  /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  Number.isFinite(Date.parse(value)) &&
  new Date(value).toISOString().slice(0, 10) === value
const timestamp = (value: unknown) =>
  value === null || (text(value) && Number.isFinite(Date.parse(value)))
export const option = (value: unknown) =>
  record(value) && text(value.id) && text(value.name)
const networkOption = (value: unknown) =>
  record(value) &&
  option(value) &&
  (value.configuredOrder === undefined ||
    (typeof value.configuredOrder === "number" &&
      Number.isInteger(value.configuredOrder) &&
      value.configuredOrder >= 0))

export function isCollectionResponse(
  value: Record<string, unknown>
): value is Record<string, unknown> & CollectionResponse {
  if (
    !Array.isArray(value.networks) ||
    !value.networks.every(networkOption) ||
    !Array.isArray(value.borrowers) ||
    !value.borrowers.every(option) ||
    !Array.isArray(value.synchronizations) ||
    !value.synchronizations.every(
      (state: unknown) =>
        record(state) &&
        text(state.networkId) &&
        timestamp(state.lastAttemptAt) &&
        [null, "success", "partial", "failed"].some(
          (result) => result === state.result
        ) &&
        ["complete", "partial", "unavailable"].some(
          (coverage) => coverage === state.coverage
        ) &&
        timestamp(state.lastCompleteSuccessAt) &&
        typeof state.hasCurrentAccountCoverage === "boolean" &&
        typeof state.isStale === "boolean"
    ) ||
    typeof value.hasConfiguredAccounts !== "boolean" ||
    !text(value.timeZone)
  )
    return false
  // Intl throws for unsupported time zones.
  new Intl.DateTimeFormat("fr-FR", { timeZone: value.timeZone }).format()
  return true
}

export function isStale(state: Synchronization, now: number): boolean {
  return (
    state.isStale ||
    (state.lastCompleteSuccessAt !== null &&
      now - Date.parse(state.lastCompleteSuccessAt) > 24 * 60 * 60 * 1000)
  )
}

export function isCurrent(state: Synchronization, now: number): boolean {
  return (
    state.coverage === "complete" &&
    state.hasCurrentAccountCoverage &&
    state.result === "success" &&
    state.lastCompleteSuccessAt !== null &&
    !isStale(state, now)
  )
}

export function confidence(
  states: Synchronization[],
  now: number,
  readFailed = false
) {
  return {
    unavailable:
      states.length > 0 && states.every((s) => s.coverage === "unavailable"),
    complete:
      states.length > 0 && states.every((s) => s.coverage === "complete"),
    reliable:
      !readFailed &&
      states.length > 0 &&
      states.every((s) => isCurrent(s, now)),
  }
}
