import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"

export function CollectionReadError({
  collection,
  initial = false,
  isLoading,
  retry,
}: {
  collection: string
  initial?: boolean
  isLoading: boolean
  retry: () => void
}) {
  return (
    <Alert variant="destructive">
      <AlertTitle>
        {initial
          ? `Impossible de charger ${collection}`
          : `Impossible d’actualiser ${collection}`}
      </AlertTitle>
      <AlertDescription>
        <p>
          {initial
            ? "Réessayez dans quelques instants."
            : "Les dernières données reçues restent affichées."}
        </p>
        <Button variant="outline" onClick={retry} disabled={isLoading}>
          {isLoading ? "Chargement…" : "Réessayer"}
        </Button>
      </AlertDescription>
    </Alert>
  )
}
