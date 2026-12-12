import type { BookingCreateRequest, BookingResponse } from '../types/booking'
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
