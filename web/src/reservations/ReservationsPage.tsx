import { useState } from "react"
import { ListFilterIcon, XIcon } from "lucide-react"
import { useSearchParams } from "react-router"

import { confidence } from "@/collections/collection-api"
import { CollectionReadError } from "@/collections/collection-read-error"
import { CollectionSynchronizationStatus } from "@/collections/collection-synchronization-status"
import { useCalendarDate } from "@/collections/use-calendar-date"
import { useCollection } from "@/collections/use-collection"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import {
  ReservationCoverageAlert,
  ReservationEmptyState,
} from "./reservation-data-states"
import { ReservationFilters } from "./reservation-filters"
import { ReservationList } from "./reservation-list"
import {
  fetchReservations,
  type ReservationsResponse,
} from "./reservations-api"
import {
  emptyFilters,
  filterParams,
  parseFilters,
  pickupSeverityLabels,
  selectReservations,
  statusLabels,
  type ReservationFilters as Filters,
} from "./reservations"

export function ReservationsPage() {
  const { data, error, now, isLoading, retry } =
    useCollection(fetchReservations)
  return (
    <section
      aria-labelledby="reservations-heading"
      className="flex flex-col gap-6"
    >
      <h1 id="reservations-heading" className="text-2xl font-semibold">
        Réservations en cours
      </h1>
      {error && (
        <CollectionReadError
          collection="les réservations"
          initial={!data}
          isLoading={isLoading}
          retry={retry}
        />
      )}
      {data ? (
        <LoadedReservations data={data} error={error} now={now} />
      ) : (
        !error && <p role="status">Chargement des réservations…</p>
      )}
    </section>
  )
}

function LoadedReservations({
  data,
  error,
  now,
}: {
  data: ReservationsResponse
  error: boolean
  now: number
}) {
  const {
    borrowers,
    hasConfiguredAccounts,
    networks,
    pickupLibraries,
    reservations,
    synchronizations,
    timeZone,
  } = data
  const [params, setParams] = useSearchParams()
  const today = useCalendarDate(timeZone)
  const filters = parseFilters(params, data)
  const [open, setOpen] = useState(false)
  const [pending, setPending] = useState(filters)

  const apply = (value: Filters) =>
    setParams(filterParams(value), { replace: true })
  const scopeFor = (network: string) =>
    confidence(
      synchronizations.filter(
        (state) => !network || state.networkId === network
      ),
      now,
      error
    )
  const scope = scopeFor(filters.network)
  const total = scopeFor("")
  const visible = selectReservations(reservations, filters, today)
  const activeFilters = getActiveFilters(filters, data, apply)
  const options = { networks, pickupLibraries, borrowers }
  const pendingScope = scopeFor(pending.network)
  const pendingCount = selectReservations(reservations, pending, today).length
  const hasFilters = activeFilters.length > 0

  return (
    <>
      {hasConfiguredAccounts && (
        <>
          <ReservationCoverageAlert scope={scope} />
          <div className="hidden md:block">
            <ReservationFilters value={filters} onChange={apply} {...options} />
          </div>
          <div className="flex items-center justify-between gap-3">
            <p role="status" className="text-sm">
              {countLabel(visible.length, scope)}
              {hasFilters && (
                <span className="text-muted-foreground">
                  {" "}
                  sur {countLabel(reservations.length, total)} au total
                </span>
              )}
            </p>
            <p className="hidden text-sm text-muted-foreground md:block">
              Disponibles en premier
            </p>
            <Dialog
              open={open}
              onOpenChange={(nextOpen) => {
                if (nextOpen) setPending(filters)
                setOpen(nextOpen)
              }}
            >
              <DialogTrigger
                render={<Button variant="outline" className="md:hidden" />}
              >
                <ListFilterIcon aria-hidden="true" data-icon="inline-start" />
                Filtres{hasFilters ? ` (${activeFilters.length})` : ""}
              </DialogTrigger>
              <DialogContent className="flex max-h-[calc(100dvh-2rem)] flex-col">
                <DialogHeader className="shrink-0">
                  <div className="flex flex-wrap items-center justify-between gap-2 pr-8">
                    <DialogTitle>Filtrer les réservations</DialogTitle>
                    {filterParams(pending).size > 0 && (
                      <Button
                        variant="link"
                        size="sm"
                        onClick={() => setPending(emptyFilters)}
                      >
                        Réinitialiser
                      </Button>
                    )}
                  </div>
                  <DialogDescription className="sr-only">
                    Choisissez vos filtres, puis appuyez sur Afficher.
                  </DialogDescription>
                </DialogHeader>
                <div className="-mx-4 min-h-0 overflow-y-auto px-4">
                  <ReservationFilters
                    value={pending}
                    onChange={setPending}
                    mobile
                    {...options}
                  />
                </div>
                <DialogFooter className="shrink-0">
                  <Button
                    className="h-auto min-h-9 w-full whitespace-normal"
                    onClick={() => {
                      apply(pending)
                      setOpen(false)
                    }}
                  >
                    Afficher{" "}
                    {pendingScope.unavailable
                      ? "les réservations connues"
                      : countLabel(pendingCount, pendingScope)}
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          </div>
          {hasFilters && (
            <div
              role="group"
              aria-label="Filtres actifs"
              className="flex flex-wrap items-center gap-2"
            >
              {activeFilters.map(({ label, remove }) => (
                <Button
                  key={label}
                  variant="outline"
                  size="sm"
                  className="h-auto max-w-full text-left whitespace-normal"
                  aria-label={`Retirer le filtre ${label}`}
                  onClick={remove}
                >
                  {label}
                  <XIcon aria-hidden="true" data-icon="inline-end" />
                </Button>
              ))}
              <Button
                variant="link"
                size="sm"
                onClick={() => apply(emptyFilters)}
              >
                Effacer les filtres
              </Button>
            </div>
          )}
        </>
      )}

      {visible.length ? (
        <ReservationList
          reservations={visible}
          today={today}
          networks={networks}
          borrowers={borrowers}
        />
      ) : (
        <ReservationEmptyState
          hasConfiguredAccounts={hasConfiguredAccounts}
          scope={scope}
          hasFilters={hasConfiguredAccounts && hasFilters}
          clearFilters={() => apply(emptyFilters)}
        />
      )}

      {synchronizations.length > 0 && (
        <CollectionSynchronizationStatus
          title="Dernière mise à jour complète des réservations"
          synchronizations={synchronizations}
          networks={networks}
          timeZone={timeZone}
          now={now}
        />
      )}
    </>
  )
}

function countLabel(count: number, scope: ReturnType<typeof confidence>) {
  if (scope.unavailable) return "—"
  const noun = count > 1 ? "réservations" : "réservation"
  const qualifier = scope.reliable ? "" : count > 1 ? " connues" : " connue"
  return `${count} ${noun}${qualifier}`
}

function getActiveFilters(
  filters: Filters,
  data: ReservationsResponse,
  apply: (next: Filters) => void
) {
  const options = [
    {
      key: "network",
      label: "Réseau",
      value: data.networks.find(({ id }) => id === filters.network)?.name,
    },
    {
      key: "pickupLibrary",
      label: "Bibliothèque de retrait",
      value: data.pickupLibraries.find(({ id }) => id === filters.pickupLibrary)
        ?.name,
    },
    {
      key: "borrower",
      label: "Emprunteur",
      value: data.borrowers.find(({ id }) => id === filters.borrower)?.name,
    },
    {
      key: "status",
      label: "État",
      value: filters.status ? statusLabels[filters.status] : "",
    },
  ] as const
  return [
    ...options
      .filter(({ value }) => value)
      .map(({ key, label, value }) => ({
        label: `${label} : ${value}`,
        remove: () => apply({ ...filters, [key]: "" }),
      })),
    ...filters.severities.map((severity) => ({
      label: `Échéance : ${pickupSeverityLabels[severity]}`,
      remove: () =>
        apply({
          ...filters,
          severities: filters.severities.filter((value) => value !== severity),
        }),
    })),
  ]
}
