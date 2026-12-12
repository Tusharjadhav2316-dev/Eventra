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
