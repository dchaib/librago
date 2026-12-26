import { useId } from "react"

import { Checkbox } from "@/components/ui/checkbox"
import {
  Field,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "@/components/ui/field"
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import type { Option } from "./collection-api"

const allValue = "__all__"

export function FilterChoice({
  label,
  all,
  options,
  value,
  onChange,
}: {
  label: string
  all: string
  options: Option[]
  value: string
  onChange: (value: string) => void
}) {
  const id = useId()
  const items = [
    { label: all, value: allValue },
    ...options.map((option) => ({ label: option.name, value: option.id })),
  ]

  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Select
        items={items}
        value={value || allValue}
        onValueChange={(next) =>
          onChange(next === allValue || next === null ? "" : next)
        }
      >
        <SelectTrigger id={id} className="max-w-full">
          <SelectValue className="min-w-0" />
        </SelectTrigger>
        <SelectContent
          alignItemWithTrigger={false}
          className="w-max max-w-(--available-width) min-w-(--anchor-width)"
        >
          <SelectGroup>
            {items.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
    </Field>
  )
}

export function DeadlineFilter<T extends string>({
  values,
  choices,
  labels,
  onChange,
  mobile,
}: {
  values: T[]
  choices: readonly T[]
  labels: Record<T, string>
  onChange: (values: T[]) => void
  mobile?: boolean
}) {
  const id = useId()
  const summary = values.length
    ? `${values.length} niveau${values.length > 1 ? "x" : ""} sélectionné${values.length > 1 ? "s" : ""}`
    : "Toutes les échéances"
  const severityItems = [
    { value: allValue, label: "Toutes les échéances" },
    ...choices.map((severity) => ({
      value: severity,
      label: labels[severity],
    })),
  ]

  return mobile ? (
    <FieldSet>
      <FieldLegend variant="label">Échéance</FieldLegend>
      <FieldGroup data-slot="checkbox-group">
        {choices.map((severity) => (
          <Field key={severity} orientation="horizontal">
            <Checkbox
              id={`${id}-${severity}`}
              checked={values.includes(severity)}
              onCheckedChange={(checked) =>
                onChange(
                  checked
                    ? [...values, severity]
                    : values.filter((entry) => entry !== severity)
                )
              }
            />
            <FieldLabel htmlFor={`${id}-${severity}`}>
              {labels[severity]}
            </FieldLabel>
          </Field>
        ))}
      </FieldGroup>
    </FieldSet>
  ) : (
    <Field>
      <FieldLabel htmlFor={id}>Échéance</FieldLabel>
      <Select
        multiple
        items={severityItems}
        value={values.length ? values : [allValue]}
        onValueChange={(selected) =>
          onChange(
            values.length && selected.includes(allValue)
              ? []
              : choices.filter((severity) => selected.includes(severity))
          )
        }
      >
        <SelectTrigger id={id} aria-label={`Filtrer par échéance : ${summary}`}>
          <SelectValue className="min-w-0">{summary}</SelectValue>
        </SelectTrigger>
        <SelectContent
          alignItemWithTrigger={false}
          className="w-max max-w-(--available-width) min-w-(--anchor-width)"
        >
          <SelectGroup>
            {severityItems.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
    </Field>
  )
}
