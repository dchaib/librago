import { isCurrent, type CollectionResponse } from "./collection-api"

export function CollectionSynchronizationStatus({
  title,
  synchronizations,
  networks,
  timeZone,
  now,
}: Pick<CollectionResponse, "synchronizations" | "networks" | "timeZone"> & {
  title: string
  now: number
}) {
  return (
    <footer className="border-t border-border/60 pt-3 text-xs text-muted-foreground">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 className="font-medium">{title}</h2>
        <p>Fuseau horaire : {timeZone}</p>
      </div>
      <dl className="mt-1 grid gap-x-4 gap-y-1 sm:grid-cols-2">
        {synchronizations.map((state) => (
          <div key={state.networkId}>
            <dt className="mr-2 inline font-medium">
              {networks.find((n) => n.id === state.networkId)?.name}
            </dt>
            <dd className="inline">
              {state.lastCompleteSuccessAt ? (
                <time dateTime={state.lastCompleteSuccessAt}>
                  {new Intl.DateTimeFormat("fr-FR", {
                    timeZone,
                    dateStyle: "short",
                    timeStyle: "short",
                  }).format(new Date(state.lastCompleteSuccessAt))}
                </time>
              ) : (
                "Aucune mise à jour complète"
              )}
              {!isCurrent(state, now) && (
                <span className="block">
                  {state.coverage === "unavailable"
                    ? "Données non vérifiées"
                    : state.coverage === "partial"
                      ? "Données incomplètes"
                      : "Dernier état connu"}
                  {state.result === "failed"
                    ? " · Dernière mise à jour échouée"
                    : state.result === "partial"
                      ? " · Dernière mise à jour incomplète"
                      : ""}
                  {!state.hasCurrentAccountCoverage &&
                    " · Mise à jour requise pour les comptes actuels"}
                  {(state.isStale ||
                    (state.lastCompleteSuccessAt &&
                      now - Date.parse(state.lastCompleteSuccessAt) >
                        86_400_000)) &&
                    " · Dernière mise à jour complète il y a plus de 24 h"}
                </span>
              )}
            </dd>
          </div>
        ))}
      </dl>
    </footer>
  )
}
