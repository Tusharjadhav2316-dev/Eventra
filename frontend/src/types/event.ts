export interface EventItem {
  id: number
  event_code: string
  name: string
  venue: string
  category: string
  event_datetime: string
  ticket_price: string
  available_seats: number
  created_at: string
  updated_at: string
}

export interface EventSearchParams {
  name?: string
  venue?: string
  category?: string
  start_date?: string
  end_date?: string
  min_price?: string
  max_price?: string
  limit?: number
  offset?: number
}

export interface EventFilterValues {
  name: string
  venue: string
  category: string
  startDate: string
  endDate: string
  minPrice: string
  maxPrice: string
}

export const DEFAULT_EVENT_FILTER_VALUES: EventFilterValues = {
  name: '',
  venue: '',
  category: '',
  startDate: '',
  endDate: '',
  minPrice: '',
  maxPrice: '',
}

export interface EventWritePayload {
  event_code: string
  name: string
  venue: string
  category: string
  event_datetime: string
  ticket_price: string
  available_seats: number
}

export interface AddSeatsRequest {
  seats_to_add: number
}
