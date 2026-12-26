import { TableHead, TableHeader, TableRow } from "@/components/ui/table"

export function CollectionTableHeader({
  deadlineLabel,
}: {
  deadlineLabel: string
}) {
  return (
    <TableHeader>
      <TableRow>
        <TableHead scope="col">Document</TableHead>
        <TableHead scope="col" className="w-40">
          Réseau
        </TableHead>
        <TableHead scope="col" className="w-28">
          Emprunteur
        </TableHead>
        <TableHead scope="col" className="w-36 text-right">
          {deadlineLabel}
        </TableHead>
      </TableRow>
    </TableHeader>
  )
}
