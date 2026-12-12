import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { AdminRoute } from './components/AdminRoute'
import { ProtectedRoute } from './components/ProtectedRoute'
import { AuthProvider } from './context/AuthContext'
import { MainLayout } from './layouts/MainLayout'
import { AddSeatsPage } from './pages/AddSeatsPage'
import { AdminDashboardPage } from './pages/AdminDashboardPage'
import { BookingConfirmationPage } from './pages/BookingConfirmationPage'
import { CreateEventPage } from './pages/CreateEventPage'
import { EditEventPage } from './pages/EditEventPage'
import { EventDetailPage } from './pages/EventDetailPage'
import { HomePage } from './pages/HomePage'
import { LoginPage } from './pages/LoginPage'
import { MyBookingsPage } from './pages/MyBookingsPage'
import { RegisterPage } from './pages/RegisterPage'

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
              <Route path="/bookings" element={<MyBookingsPage />} />
            </Route>

            <Route element={<AdminRoute />}>
              <Route path="/admin" element={<AdminDashboardPage />} />
              <Route path="/admin/events/new" element={<CreateEventPage />} />
              <Route path="/admin/events/:eventId/edit" element={<EditEventPage />} />
              <Route path="/admin/events/:eventId/seats" element={<AddSeatsPage />} />
            </Route>
          </Routes>
        </MainLayout>
      </BrowserRouter>
    </AuthProvider>
  )
}

export default App
