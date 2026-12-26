import {
  LandmarkIcon,
  MapPinIcon,
  TriangleAlertIcon,
  UserRoundIcon,
  type LucideIcon,
} from "lucide-react"

import { remainingDays } from "@/collections/calendar"
import type { Option } from "@/collections/collection-api"
import { CollectionTableHeader } from "@/collections/collection-table-header"
import { DocumentCover } from "@/collections/document-cover"
import {
  Item,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemMedia,
  ItemTitle,
} from "@/components/ui/item"
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableRow,
} from "@/components/ui/table"
import {
  relativePickupDeadline,
  statusLabels,
  type Reservation,
} from "./reservations"

const dateFormatter = new Intl.DateTimeFormat("fr-FR", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
})

const accessibleDateFormatter = new Intl.DateTimeFormat("fr-FR", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
})

function PickupDeadlineDate({ date }: { date: string }) {
  const value = new Date(`${date}T00:00:00Z`)
  return (
    <time dateTime={date} className="text-sm text-muted-foreground">
      <span className="sr-only">
        Retrait au plus tard le {accessibleDateFormatter.format(value)}
      </span>
      <span aria-hidden="true">{dateFormatter.format(value)}</span>
    </time>
  )
}

function ReservationTitle({
  reservation: { title, author },
  heading,
}: {
  reservation: Reservation
  heading?: boolean
}) {
  return (
    <>
      <ItemTitle className="line-clamp-none">
        {heading ? <h2>{title}</h2> : title}
      </ItemTitle>
      {author && (
        <ItemDescription className="line-clamp-none">{author}</ItemDescription>
      )}
    </>
  )
}

function Metadata({
  icon: Icon,
  label,
  value,
}: {
  icon: LucideIcon
  label: string
  value: string | null | undefined
}) {
  if (!value) return null
  return (
    <div className="flex min-w-0 items-start gap-1">
      <ItemMedia variant="icon" className="mt-0.5 text-muted-foreground">
        <Icon aria-hidden="true" />
      </ItemMedia>
      <ItemDescription className="line-clamp-none min-w-0">
        <span className="sr-only">{label} : </span>
        {value}
      </ItemDescription>
    </div>
  )
}

function PickupLibrary({ name }: { name: string | null }) {
  return (
    <Metadata icon={MapPinIcon} label="Bibliothèque de retrait" value={name} />
  )
}

function StatusAndDeadline({
  reservation: { status, statusLabel, pickupDeadline },
  today,
}: {
  reservation: Reservation
  today: string
}) {
  if (status === "available" && pickupDeadline) {
    const days = remainingDays(pickupDeadline, today)
    return (
      <div className="flex min-w-0 flex-col gap-1 text-right">
        <p className="text-sm font-medium">
          {days < 0 && (
            <TriangleAlertIcon
              aria-hidden="true"
              className="mr-1 inline size-3.5 align-text-bottom"
            />
          )}
          {relativePickupDeadline(days)}
        </p>
        <PickupDeadlineDate date={pickupDeadline} />
      </div>
    )
  }

  const label =
    status === "available"
      ? statusLabels.available
      : statusLabel || statusLabels[status]
  return (
    <div className="flex min-w-0 flex-col gap-1 text-right text-sm">
      <p className="font-medium">{label}</p>
      {pickupDeadline && <PickupDeadlineDate date={pickupDeadline} />}
    </div>
  )
}

export function ReservationList({
  reservations,
  today,
  networks,
  borrowers,
}: {
  reservations: Reservation[]
  today: string
  networks: Option[]
  borrowers: Option[]
}) {
  const networkNames = new Map(networks.map(({ id, name }) => [id, name]))
  const borrowerNames = new Map(borrowers.map(({ id, name }) => [id, name]))
  return (
    <>
      <ItemGroup aria-label="Réservations en cours" className="md:hidden">
        {reservations.map((reservation) => (
          <Item
            key={reservation.id}
            role="listitem"
            variant="outline"
            className="flex-nowrap items-start"
          >
            <DocumentCover src={reservation.cover} />
            <ItemContent className="min-w-0 wrap-anywhere">
              <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,42%)] items-start gap-2">
                <ItemContent className="min-w-0">
                  <ReservationTitle reservation={reservation} heading />
                </ItemContent>
                <StatusAndDeadline reservation={reservation} today={today} />
              </div>
              <div className="flex flex-wrap items-start gap-x-3 gap-y-0.5">
                <Metadata
                  icon={LandmarkIcon}
                  label="Réseau"
                  value={networkNames.get(reservation.networkId)}
                />
                <Metadata
                  icon={UserRoundIcon}
                  label="Emprunteur"
                  value={borrowerNames.get(reservation.borrowerId)}
                />
                <PickupLibrary name={reservation.pickupLibrary} />
              </div>
            </ItemContent>
          </Item>
        ))}
      </ItemGroup>
      <div className="hidden md:block">
        <Table className="table-fixed">
          <TableCaption className="sr-only">
            Réservations en cours, disponibles en premier
          </TableCaption>
          <CollectionTableHeader deadlineLabel="État et échéance" />
          <TableBody>
            {reservations.map((reservation) => (
              <TableRow
                key={reservation.id}
                className="[&>td]:wrap-anywhere [&>td]:whitespace-normal"
              >
                <TableCell>
                  <Item size="xs" className="flex-nowrap">
                    <DocumentCover src={reservation.cover} />
                    <ItemContent className="min-w-0">
                      <ReservationTitle reservation={reservation} />
                    </ItemContent>
                  </Item>
                </TableCell>
                <TableCell>
                  <p>{networkNames.get(reservation.networkId)}</p>
                  <PickupLibrary name={reservation.pickupLibrary} />
                </TableCell>
                <TableCell>
                  {borrowerNames.get(reservation.borrowerId)}
                </TableCell>
                <TableCell className="text-right">
                  <StatusAndDeadline reservation={reservation} today={today} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </>
  )
}
