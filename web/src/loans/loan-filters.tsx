import { DeadlineFilter, FilterChoice } from "@/collections/collection-filters"
import { FieldGroup } from "@/components/ui/field"
import { severities, severityLabels, type Filters, type Option } from "./loans"

export function LoanFilters({
  value,
  onChange,
  mobile,
  networks,
  borrowers,
}: {
  value: Filters
  onChange: (filters: Filters) => void
  mobile?: boolean
  networks: Option[]
  borrowers: Option[]
}) {
  return (
    <FieldGroup className={mobile ? undefined : "grid grid-cols-3 items-start"}>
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
      <DeadlineFilter
        values={value.severities}
        choices={severities}
        labels={severityLabels}
        mobile={mobile}
        onChange={(severities) => onChange({ ...value, severities })}
      />
    </FieldGroup>
  )
}
