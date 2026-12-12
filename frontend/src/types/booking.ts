export type BookingStatus = 'CONFIRMED' | 'CANCELLED'

export interface BookingCreateRequest {
  tickets: number
}

export interface BookingResponse {
  id: number
  user_id: number
  event_id: number
  tickets: number
  unit_price: string
  total_price: string
  booking_datetime: string
  status: BookingStatus
}
