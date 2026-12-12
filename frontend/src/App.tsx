import { BrowserRouter, Link, Route, Routes } from 'react-router-dom'
import { ProtectedRoute } from './components/ProtectedRoute'
import { AuthProvider } from './context/AuthContext'
import { MainLayout } from './layouts/MainLayout'
import { BookingConfirmationPage } from './pages/BookingConfirmationPage'
import { EventDetailPage } from './pages/EventDetailPage'
import { HomePage } from './pages/HomePage'
import { LoginPage } from './pages/LoginPage'
import { RegisterPage } from './pages/RegisterPage'

function MyBookingsPlaceholder() {
  return (
    <section className="mx-auto max-w-lg rounded-xl border border-slate-200 bg-white p-6 text-center shadow-xs">
      <h1 className="text-xl font-bold text-slate-900">My Bookings</h1>
      <p className="mt-2 text-sm text-slate-600">
        Customer booking history and cancellation workflow will be implemented in the
        next stage.
      </p>
      <Link
        to="/"
        className="mt-5 inline-flex min-h-11 items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
      >
        Browse Events
      </Link>
    </section>
  )
}

export function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <MainLayout>
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/events/:eventId" element={<EventDetailPage />} />
            <Route element={<ProtectedRoute />}>
              <Route
                path="/bookings/confirmation"
                element={<BookingConfirmationPage />}
              />
              <Route path="/bookings" element={<MyBookingsPlaceholder />} />
            </Route>
          </Routes>
        </MainLayout>
      </BrowserRouter>
    </AuthProvider>
  )
}

export default App
