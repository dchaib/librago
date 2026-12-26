import { DeadlineFilter, FilterChoice } from "@/collections/collection-filters"
import { FieldGroup } from "@/components/ui/field"
import type { ReservationsResponse } from "./reservations-api"
import {
  isStatus,
  pickupSeverities,
  pickupSeverityLabels,
  statusOptions,
  type ReservationFilters as Filters,
} from "./reservations"

export function ReservationFilters({
  value,
  onChange,
  mobile,
  networks,
  borrowers,
  pickupLibraries,
}: Pick<ReservationsResponse, "networks" | "borrowers" | "pickupLibraries"> & {
  value: Filters
  onChange: (filters: Filters) => void
  mobile?: boolean
}) {
  return (
    <FieldGroup
      className={
        mobile
          ? undefined
          : "grid grid-cols-3 items-start lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)_minmax(0,1.3fr)_minmax(0,0.8fr)_minmax(0,1.1fr)]"
      }
    >
      <FilterChoice
        label="Réseau"
        all="Tous les réseaux"
        options={networks}
        value={value.network}
        onChange={(network) => onChange({ ...value, network })}
      />
      <FilterChoice
        label="Emprunteur"
        all="Tous les emprunteurs"
        options={borrowers}
        value={value.borrower}
        onChange={(borrower) => onChange({ ...value, borrower })}
      />
      <FilterChoice
        label="Bibliothèque de retrait"
        all="Toutes les bibliothèques"
        options={pickupLibraries}
        value={value.pickupLibrary}
        onChange={(pickupLibrary) => onChange({ ...value, pickupLibrary })}
      />
      <FilterChoice
        label="État"
        all="Tous les états"
        options={statusOptions}
        value={value.status}
        onChange={(status) =>
          onChange({ ...value, status: isStatus(status) ? status : "" })
        }
      />
      <DeadlineFilter
        values={value.severities}
        choices={pickupSeverities}
        labels={pickupSeverityLabels}
        mobile={mobile}
        onChange={(severities) => onChange({ ...value, severities })}
      />
    </FieldGroup>
  )
}
