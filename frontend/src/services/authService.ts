import type {
  LoginRequest,
  RegisterRequest,
  TokenResponse,
  User,
} from '../types/auth'
import { apiClient } from './api'

export async function registerUser(payload: RegisterRequest): Promise<User> {
  const response = await apiClient.post<User>('/api/auth/register', payload)
  return response.data
}

export async function loginUser(payload: LoginRequest): Promise<TokenResponse> {
  const response = await apiClient.post<TokenResponse>('/api/auth/login', payload)
  return response.data
}

export async function fetchCurrentUser(): Promise<User> {
  const response = await apiClient.get<User>('/api/auth/me')
  return response.data
}
