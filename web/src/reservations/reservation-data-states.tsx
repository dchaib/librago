import { BookOpenIcon } from "lucide-react"

import type { confidence } from "@/collections/collection-api"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"

export function ReservationCoverageAlert({
  scope,
}: {
  scope: ReturnType<typeof confidence>
}) {
  if (scope.reliable) return null

  let title = "Dernier état connu des réservations"
  let description =
    "Les réservations affichées peuvent avoir changé. Consultez le détail par réseau ci-dessous."
  if (scope.unavailable) {
    title = "Données des réservations indisponibles"
    description =
      "Les réservations de ces comptes restent à vérifier. Les données déjà enregistrées restent visibles."
  } else if (!scope.complete) {
    title = "Couverture partielle des réservations"
    description =
      "Les compteurs et la liste portent sur les données connues. Certains comptes restent à vérifier."
  }
  return (
    <Alert>
      <AlertTitle>{title}</AlertTitle>
      <AlertDescription>{description}</AlertDescription>
    </Alert>
  )
}

export function ReservationEmptyState({
  hasConfiguredAccounts,
  scope,
  hasFilters,
  clearFilters,
}: {
  hasConfiguredAccounts: boolean
  scope: ReturnType<typeof confidence>
  hasFilters: boolean
  clearFilters: () => void
}) {
  let title = "Aucune réservation en cours"
  let description =
    "La dernière synchronisation complète a confirmé ce résultat."
  if (!hasConfiguredAccounts) {
    title = "Aucun compte de bibliothèque configuré"
    description =
      "Ajoutez un compte dans la configuration du serveur pour afficher les réservations."
  } else if (hasFilters) {
    title = scope.reliable
      ? "Aucune réservation ne correspond aux filtres"
      : "Aucune réservation connue ne correspond aux filtres"
    description = "Modifiez ou effacez les filtres pour élargir les résultats."
  } else if (scope.unavailable) {
    title = "Dans l’attente de données vérifiées"
    description =
      "Les réservations apparaîtront dès qu’un compte aura été synchronisé."
  } else if (!scope.reliable) {
    title = "Aucune réservation dans les données connues"
    description = "Consultez l’état de synchronisation des réseaux ci-dessous."
  }
  return (
    <Empty>
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <BookOpenIcon aria-hidden="true" />
        </EmptyMedia>
        <EmptyTitle>
          <h2>{title}</h2>
        </EmptyTitle>
        <EmptyDescription>{description}</EmptyDescription>
      </EmptyHeader>
      {hasFilters && (
        <EmptyContent>
          <Button variant="outline" onClick={clearFilters}>
            Effacer les filtres
          </Button>
        </EmptyContent>
      )}
    </Empty>
  )
}
