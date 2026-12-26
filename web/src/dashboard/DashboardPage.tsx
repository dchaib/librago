import type { ReactNode } from "react"
import { TriangleAlertIcon } from "lucide-react"
import { Link } from "react-router"

import { useCalendarDate } from "@/collections/use-calendar-date"
import { useCollection } from "@/collections/use-collection"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader } from "@/components/ui/card"
import { Empty, EmptyHeader, EmptyTitle } from "@/components/ui/empty"
import { fetchLoans } from "@/loans/loans-api"
import { formatDueDate } from "@/loans/loans"
import { fetchReservations } from "@/reservations/reservations-api"
import { summarizeDashboard } from "./dashboard"

type Dashboard = ReturnType<typeof summarizeDashboard>

export function DashboardPage() {
  const loans = useCollection(fetchLoans)
  const reservations = useCollection(fetchReservations)
  const today = useCalendarDate(
    loans.data?.timeZone ?? reservations.data?.timeZone
  )
  const dashboard = summarizeDashboard(loans, reservations, today)
  const noAccounts =
    loans.data &&
    reservations.data &&
    !loans.data.hasConfiguredAccounts &&
    !reservations.data.hasConfiguredAccounts

  const failedReads = [
    {
      read: loans,
      label: "Recharger les prêts",
      pending: "Chargement des prêts…",
    },
    {
      read: reservations,
      label: "Recharger les réservations",
      pending: "Chargement des réservations…",
    },
  ].filter(({ read }) => read.error)

  return (
    <section
      aria-labelledby="dashboard-heading"
      className="flex flex-col gap-5"
    >
      <h1 id="dashboard-heading" className="text-2xl font-semibold">
        Accueil
      </h1>
      <GlobalAttention dashboard={dashboard} />
      {dashboard.showWarning && (
        <Alert>
          <TriangleAlertIcon aria-hidden="true" />
          <AlertTitle>Données à vérifier</AlertTitle>
          <AlertDescription>
            <p>
              Les données affichées peuvent être incomplètes ou avoir changé.
            </p>
            {failedReads.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {failedReads.map(({ label, pending, read }) => (
                  <Button
                    key={label}
                    variant="outline"
                    size="sm"
                    disabled={read.isLoading}
                    onClick={read.retry}
                  >
                    {read.isLoading ? pending : label}
                  </Button>
                ))}
              </div>
            )}
          </AlertDescription>
        </Alert>
      )}
      {dashboard.networks.map((network) => (
        <NetworkSummary key={network.id} network={network} />
      ))}
      {noAccounts && (
        <Empty>
          <EmptyHeader>
            <EmptyTitle>
              <h2>Aucun compte de bibliothèque configuré</h2>
            </EmptyTitle>
          </EmptyHeader>
        </Empty>
      )}
      {!dashboard.networks.length &&
        !noAccounts &&
        ((!loans.data && !loans.error) ||
          (!reservations.data && !reservations.error)) && (
          <p role="status">Chargement de l’accueil…</p>
        )}
    </section>
  )
}

function GlobalAttention({ dashboard }: { dashboard: Dashboard }) {
  const {
    overdueLoans,
    urgentLoans,
    urgentReservations,
    loansCurrent,
    reservationsCurrent,
  } = dashboard
  if (!overdueLoans.count && !urgentLoans.count && !urgentReservations.count)
    return null

  return (
    <Card size="sm">
      <CardHeader>
        <h2 className="font-semibold">À traiter</h2>
      </CardHeader>
      <CardContent className="flex flex-col gap-2">
        {overdueLoans.count > 0 && (
          <div className="flex flex-wrap items-baseline gap-x-3">
            <Badge variant="destructive">Critique</Badge>
            <DashboardLink
              to={overdueLoans.to}
              label={`${loanCount(overdueLoans.count, loansCurrent)} en retard`}
            />
          </div>
        )}
        {(urgentLoans.count > 0 || urgentReservations.count > 0) && (
          <div className="flex flex-wrap items-baseline gap-x-3">
            <Badge variant="secondary">Urgent</Badge>
            <ul>
              {urgentLoans.count > 0 && (
                <li>
                  <DashboardLink
                    to={urgentLoans.to}
                    label={`${loanCount(urgentLoans.count, loansCurrent)} à rendre très prochainement`}
                  />
                </li>
              )}
              {urgentReservations.count > 0 && (
                <li>
                  <DashboardLink
                    to={urgentReservations.to}
                    label={`${reservationCount(urgentReservations.count, reservationsCurrent)} avec une date limite de retrait très proche ou dépassée`}
                  />
                </li>
              )}
            </ul>
          </div>
        )}
      </CardContent>
    </Card>
  )
}

function NetworkSummary({
  network: { name, loans, reservations },
}: {
  network: Dashboard["networks"][number]
}) {
  const loansCurrent = loans.status === "current"
  const reservationsCurrent = reservations.status === "current"
  return (
    <Card size="sm" className="gap-0">
      <CardHeader className="border-b">
        <h2 className="text-base font-semibold wrap-anywhere">{name}</h2>
      </CardHeader>
      <CardContent className="grid divide-y sm:grid-cols-2 sm:divide-x sm:divide-y-0">
        <div className="py-3 sm:pr-3 sm:pb-0">
          <CollectionSummary title="Prêts" collection={loans}>
            <li className="font-medium">
              <DashboardLink
                to={loans.total.to}
                label={loanCount(loans.total.count, loansCurrent)}
                network={name}
              />
            </li>
            {loans.total.count > 0 && (
              <li>
                {loans.nextReturn ? (
                  <DeadlineDate
                    date={loans.nextReturn}
                    label={
                      loansCurrent ? "Prochain retour" : "Prochain retour connu"
                    }
                  />
                ) : loansCurrent ? (
                  "Aucune date de retour à venir"
                ) : (
                  "Aucune date de retour à venir dans les données connues"
                )}
              </li>
            )}
          </CollectionSummary>
        </div>
        <div className="pt-3 sm:pl-3">
          <CollectionSummary title="Réservations" collection={reservations}>
            <li className="font-medium">
              <DashboardLink
                to={reservations.total.to}
                label={reservationCount(
                  reservations.total.count,
                  reservationsCurrent
                )}
                network={name}
              />
            </li>
            <li>
              {reservations.available.count > 0 ? (
                <DashboardLink
                  to={reservations.available.to}
                  label={`${reservationCount(reservations.available.count, reservationsCurrent)} ${reservations.available.count === 1 ? "disponible" : "disponibles"}`}
                  network={name}
                />
              ) : reservationsCurrent ? (
                "Aucune disponible"
              ) : (
                "Aucune réservation connue disponible"
              )}
            </li>
            {reservations.available.count > 0 && (
              <li>
                {reservations.nextPickup ? (
                  <DeadlineDate
                    date={reservations.nextPickup}
                    label={
                      reservationsCurrent
                        ? "Prochaine date limite de retrait"
                        : "Prochaine date limite de retrait connue"
                    }
                  />
                ) : reservationsCurrent ? (
                  "Aucune date limite de retrait à venir"
                ) : (
                  "Aucune date limite de retrait à venir dans les données connues"
                )}
              </li>
            )}
          </CollectionSummary>
        </div>
      </CardContent>
    </Card>
  )
}

function CollectionSummary({
  title,
  collection,
  children,
}: {
  title: string
  collection: Pick<
    Dashboard["networks"][number]["loans"],
    "status" | "messages"
  >
  children: ReactNode
}) {
  return (
    <>
      <h3 className="mb-1 font-medium text-muted-foreground">{title}</h3>
      {collection.status === "loading" ? (
        <p role="status">Chargement…</p>
      ) : collection.status === "unavailable" ? (
        <p>—</p>
      ) : (
        <ul>{children}</ul>
      )}
      {collection.messages.length > 0 && (
        <p className="mt-2 text-sm text-muted-foreground">
          {collection.messages.join(" ")}
        </p>
      )}
    </>
  )
}

function DeadlineDate({ date, label }: { date: string; label: string }) {
  return (
    <>
      {label} — <time dateTime={date}>{formatDueDate(date)}</time>
    </>
  )
}

function DashboardLink({
  to,
  label,
  network,
}: {
  to: string
  label: string
  network?: string
}) {
  return (
    <Link
      to={to}
      className="inline-block min-h-7 rounded-sm py-1 underline decoration-current/40 underline-offset-3 hover:decoration-current focus-visible:outline-2 focus-visible:outline-offset-2"
    >
      {label}
      {network && <span className="sr-only"> — {network}</span>}
    </Link>
  )
}

function loanCount(count: number, current: boolean) {
  if (count === 0) return current ? "Aucun prêt" : "Aucun prêt connu"
  if (count === 1) return current ? "1 prêt" : "1 prêt connu"
  return current ? `${count} prêts` : `${count} prêts connus`
}

function reservationCount(count: number, current: boolean) {
  if (count === 0)
    return current ? "Aucune réservation" : "Aucune réservation connue"
  if (count === 1) return current ? "1 réservation" : "1 réservation connue"
  return current ? `${count} réservations` : `${count} réservations connues`
}
