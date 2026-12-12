import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { registerUnauthorizedHandler } from '../services/api'
import { fetchCurrentUser, loginUser, registerUser } from '../services/authService'
import {
  clearAccessToken,
  getAccessToken,
  setAccessToken,
} from '../services/tokenStorage'
import type { LoginRequest, RegisterRequest, User } from '../types/auth'
import { AuthContext } from './authContextValue'

interface AuthProviderProps {
  children: ReactNode
}

export function AuthProvider({ children }: AuthProviderProps) {
  const [user, setUser] = useState<User | null>(null)
  const [isLoading, setIsLoading] = useState<boolean>(() => Boolean(getAccessToken()))

  useEffect(() => {
    const unregister = registerUnauthorizedHandler(() => {
      clearAccessToken()
      setUser(null)
    })

    const token = getAccessToken()
    if (!token) {
      setUser(null)
      setIsLoading(false)
      return unregister
    }

    let isCancelled = false

    async function restoreSession() {
      try {
        const currentUser = await fetchCurrentUser()
        if (!isCancelled) {
          setUser(currentUser)
        }
      } catch {
        clearAccessToken()
        if (!isCancelled) {
          setUser(null)
        }
      } finally {
        if (!isCancelled) {
          setIsLoading(false)
        }
      }
    }

    void restoreSession()

    return () => {
      isCancelled = true
      unregister()
    }
  }, [])

  const login = useCallback(async (payload: LoginRequest): Promise<User> => {
    const tokenResponse = await loginUser(payload)
    setAccessToken(tokenResponse.access_token)

    try {
      const authenticatedUser = await fetchCurrentUser()
      setUser(authenticatedUser)
      return authenticatedUser
    } catch (error) {
      clearAccessToken()
      setUser(null)
      throw error
    }
  }, [])

  const register = useCallback(async (payload: RegisterRequest): Promise<User> => {
    return registerUser(payload)
  }, [])

  const logout = useCallback(() => {
    clearAccessToken()
    setUser(null)
  }, [])

  const value = useMemo(
    () => ({
      user,
      isAuthenticated: user !== null,
      isLoading,
      login,
      register,
      logout,
    }),
    [user, isLoading, login, register, logout],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
