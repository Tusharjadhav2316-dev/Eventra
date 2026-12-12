import axios from 'axios'
import type {
  BookingCreateRequest,
  BookingHistoryItem,
  BookingResponse,
} from '../types/booking'
import { ApiServiceError, normalizeApiError } from '../utils/errors'
import { apiClient } from './api'

export async function createBooking(
  eventId: number,
  tickets: number,
): Promise<BookingResponse> {
  const payload: BookingCreateRequest = { tickets }

  try {
    const response = await apiClient.post<BookingResponse>(
      `/api/events/${eventId}/book`,
      payload,
    )
    return response.data
  } catch (error) {
    throw new ApiServiceError(
      normalizeApiError(error, 'Unable to complete booking. Please try again.'),
    )
  }
}

export async function getMyBookings(
  signal?: AbortSignal,
): Promise<BookingHistoryItem[]> {
  try {
    const response = await apiClient.get<BookingHistoryItem[]>('/api/bookings/me', {
      signal,
    })
    return response.data
  } catch (error) {
    if (axios.isCancel(error)) {
      throw error
    }
    throw new ApiServiceError(
      normalizeApiError(error, 'Unable to load your booking history. Please try again.'),
    )
  }
}

export async function cancelBooking(bookingId: number): Promise<BookingResponse> {
  try {
    const response = await apiClient.post<BookingResponse>(
      `/api/bookings/${bookingId}/cancel`,
    )
    return response.data
  } catch (error) {
    throw new ApiServiceError(
      normalizeApiError(error, 'Unable to cancel this booking. Please try again.'),
    )
  }
}
