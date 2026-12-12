import axios from 'axios'
import type { EventItem, EventSearchParams } from '../types/event'
import { ApiServiceError, normalizeApiError } from '../utils/errors'
import { apiClient } from './api'

type CleanedQueryParams = Record<string, string | number>

function buildSearchParams(filters: EventSearchParams): CleanedQueryParams {
  const params: CleanedQueryParams = {}

  const stringFields = [
    'name',
    'venue',
    'category',
    'start_date',
    'end_date',
    'min_price',
    'max_price',
  ] as const

  for (const field of stringFields) {
    const raw = filters[field]
    if (typeof raw === 'string' && raw.trim()) {
      params[field] = raw.trim()
    }
  }

  if (typeof filters.limit === 'number' && Number.isFinite(filters.limit)) {
    params.limit = filters.limit
  }

  if (typeof filters.offset === 'number' && Number.isFinite(filters.offset)) {
    params.offset = filters.offset
  }

  return params
}

export async function searchEvents(
  filters: EventSearchParams = {},
  signal?: AbortSignal,
): Promise<EventItem[]> {
  try {
    const response = await apiClient.get<EventItem[]>('/api/events/search', {
      params: buildSearchParams(filters),
      signal,
    })
    return response.data
  } catch (error) {
    if (axios.isCancel(error)) {
      throw error
    }
    throw new ApiServiceError(
      normalizeApiError(error, 'Unable to load upcoming events. Please try again.'),
    )
  }
}

export async function getEventById(
  eventId: number | string,
  signal?: AbortSignal,
): Promise<EventItem> {
  try {
    const response = await apiClient.get<EventItem>(`/api/events/${eventId}`, {
      signal,
    })
    return response.data
  } catch (error) {
    if (axios.isCancel(error)) {
      throw error
    }
    throw new ApiServiceError(
      normalizeApiError(error, 'Unable to load event details. Please try again.'),
    )
  }
}
