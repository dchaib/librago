import { BrowserRouter, Link, Route, Routes } from "react-router"

import { AppShell } from "@/components/AppShell"
import { buttonVariants } from "@/components/ui/button"
import { DashboardPage } from "@/dashboard/DashboardPage"
import { LoansPage } from "@/loans/LoansPage"
import { ReservationsPage } from "@/reservations/ReservationsPage"

function NotFoundPage() {
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Page introuvable</h1>
      <Link to="/" className={buttonVariants({ variant: "outline" })}>
        Retour à l’accueil
      </Link>
    </div>
  )
}

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<AppShell />}>
          <Route
            index
            element={
              <>
                <title>Accueil — Librago</title>
                <DashboardPage />
              </>
            }
          />
          <Route
            path="loans"
            element={
              <>
                <title>Prêts — Librago</title>
                <LoansPage />
              </>
            }
          />
          <Route
            path="reservations"
            element={
              <>
                <title>Réservations — Librago</title>
                <ReservationsPage />
              </>
            }
          />
          <Route
            path="*"
            element={
              <>
                <title>Page introuvable — Librago</title>
                <NotFoundPage />
              </>
            }
          />
        </Route>
      </Routes>
    </BrowserRouter>
  )
}

export default App
