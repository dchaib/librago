import { BrowserRouter, Route, Routes } from "react-router"

import { AppShell } from "@/components/AppShell"
import { DashboardPage } from "@/dashboard/DashboardPage"
import { LoansPage } from "@/loans/LoansPage"
import { ReservationsPage } from "@/reservations/ReservationsPage"

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<AppShell />}>
          <Route index element={<DashboardPage />} />
          <Route path="loans" element={<LoansPage />} />
          <Route path="reservations" element={<ReservationsPage />} />
        </Route>
      </Routes>
    </BrowserRouter>
  )
}

export default App
