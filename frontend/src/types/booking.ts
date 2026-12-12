export type BookingStatus = 'CONFIRMED' | 'CANCELLED'
export type BookingFilterTab = 'all' | 'confirmed' | 'cancelled'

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

export interface BookingEventSummary {
  id: number
  event_code: string
  name: string
  venue: string
  category: string
  event_datetime: string
}

export interface BookingHistoryItem extends BookingResponse {
  event: BookingEventSummary
}
